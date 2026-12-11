import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { notifyDesktop } from './desktop';
import { callApi, emitCall, ensureCallSocket, getCallServerUrl, onCallEvent } from './callSocket';

export type CallKind = 'audio' | 'video';

export type CallPeer = {
  id: string;
  name: string;
  avatarUrl?: string;
};

export type CallPhase = 'idle' | 'ringing-out' | 'ringing-in' | 'connecting' | 'active';

export type CallView = {
  callId: string;
  channelId: string;
  kind: CallKind;
  phase: CallPhase;
  peer: CallPeer;
  muted: boolean;
  cameraOff: boolean;
  startedAt?: number;
};

type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

type CallContextValue = {
  call: CallView | null;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  startCall: (opts: { channelId: string; kind: CallKind; peer: CallPeer }) => Promise<void>;
  acceptCall: () => Promise<void>;
  rejectCall: () => void;
  hangup: () => void;
  toggleMute: () => void;
  toggleCamera: () => void;
};

const FALLBACK_ICE: IceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
];

const CallCtx = createContext<CallContextValue | null>(null);

function stopStream(stream?: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

function newCallId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `call-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function mediaFailureMessage(err: unknown, kind: CallKind, action: 'start' | 'answer') {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return kind === 'video' ? 'No microphone or camera was found' : 'No microphone was found';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone or camera is already in use by another app';
  }
  if (name === 'SecurityError') {
    return 'This window cannot access the microphone';
  }
  if (kind === 'video') {
    return action === 'start'
      ? 'Allow microphone and camera to start a call'
      : 'Allow microphone and camera to answer';
  }
  return action === 'start' ? 'Allow microphone to start a call' : 'Allow microphone to answer';
}

async function getMedia(kind: CallKind) {
  const video =
    kind === 'video' ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false;
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
      video,
    });
  } catch (first) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: kind === 'video',
      });
    } catch {
      if (kind === 'video') {
        return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      throw first;
    }
  }
}

export function CallProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [call, setCall] = useState<CallView | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const remoteRef = useRef<MediaStream | null>(null);
  const callRef = useRef<CallView | null>(null);
  const iceRef = useRef<IceServer[]>(FALLBACK_ICE);
  const pendingOffer = useRef<RTCSessionDescriptionInit | null>(null);
  const pendingIce = useRef<RTCIceCandidateInit[]>([]);
  const makingOffer = useRef(false);

  callRef.current = call;

  const cleanup = useCallback((emitHangup = false) => {
    const current = callRef.current;
    if (emitHangup && current) {
      emitCall('call:hangup', { callId: current.callId });
      callApi(`/chat/calls/${current.callId}/hangup`, { method: 'POST' }).catch(() => undefined);
    }
    pcRef.current?.getSenders().forEach((sender) => {
      try {
        sender.track?.stop();
      } catch {
        /* ignore */
      }
    });
    pcRef.current?.close();
    pcRef.current = null;
    stopStream(localRef.current);
    localRef.current = null;
    remoteRef.current = null;
    pendingOffer.current = null;
    pendingIce.current = [];
    makingOffer.current = false;
    setLocalStream(null);
    setRemoteStream(null);
    setCall(null);
    callRef.current = null;
  }, []);

  const attachRemote = useCallback((ev: RTCTrackEvent) => {
    const stream = ev.streams[0] || new MediaStream([ev.track]);
    remoteRef.current = stream;
    setRemoteStream(stream);
  }, []);

  const createPeer = useCallback(() => {
    pcRef.current?.close();
    const origin = getCallServerUrl();
    const relay = origin.startsWith('https:');
    const pc = new RTCPeerConnection({
      iceServers: iceRef.current,
      iceTransportPolicy: relay ? 'relay' : 'all',
    });
    pcRef.current = pc;
    pc.onicecandidate = (ev) => {
      const current = callRef.current;
      if (!current) return;
      emitCall('call:ice', { callId: current.callId, candidate: ev.candidate });
    };
    pc.ontrack = attachRemote;
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        if (pc.connectionState === 'failed') {
          toast.error('Call dropped');
          cleanup();
        }
      }
      if (pc.connectionState === 'connected') {
        setCall((prev) =>
          prev ? { ...prev, phase: 'active', startedAt: prev.startedAt || Date.now() } : prev
        );
      }
    };
    const local = localRef.current;
    if (local) {
      for (const track of local.getTracks()) pc.addTrack(track, local);
    }
    return pc;
  }, [attachRemote, cleanup]);

  const drainIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = pendingIce.current.splice(0, pendingIce.current.length);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        /* ignore stale candidates */
      }
    }
  }, []);

  const sendOffer = useCallback(async () => {
    const pc = pcRef.current || createPeer();
    const current = callRef.current;
    if (!current) return;
    makingOffer.current = true;
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    makingOffer.current = false;
    emitCall('call:offer', { callId: current.callId, sdp: pc.localDescription });
  }, [createPeer]);

  const applyOffer = useCallback(
    async (sdp: RTCSessionDescriptionInit) => {
      const pc = pcRef.current || createPeer();
      await pc.setRemoteDescription(sdp);
      await drainIce(pc);
      const current = callRef.current;
      if (!current || current.phase === 'ringing-in') return;
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      emitCall('call:answer', { callId: current.callId, sdp: pc.localDescription });
    },
    [createPeer, drainIce]
  );

  const startCall = useCallback(
    async (opts: { channelId: string; kind: CallKind; peer: CallPeer }) => {
      if (callRef.current) {
        toast.error('You are already in a call');
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        toast.error('Calling is not supported in this window');
        return;
      }
      let stream: MediaStream;
      try {
        stream = await getMedia(opts.kind);
      } catch (err) {
        toast.error(mediaFailureMessage(err, opts.kind, 'start'));
        return;
      }
      const callId = newCallId();
      const next: CallView = {
        callId,
        channelId: opts.channelId,
        kind: opts.kind,
        phase: 'ringing-out',
        peer: opts.peer,
        muted: false,
        cameraOff: stream.getVideoTracks().length === 0,
      };
      localRef.current = stream;
      setLocalStream(stream);
      callRef.current = next;
      setCall(next);
      createPeer();
      try {
        await ensureCallSocket();
        const res = await callApi<{ data?: { iceServers?: IceServer[] } }>(
          `/chat/channels/${opts.channelId}/calls`,
          { method: 'POST', json: { callId, kind: opts.kind } }
        );
        if (res.data?.iceServers?.length) {
          iceRef.current = res.data.iceServers;
          createPeer();
        }
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : 'Could not start the call');
        cleanup();
      }
    },
    [cleanup, createPeer]
  );

  const acceptCall = useCallback(async () => {
    const current = callRef.current;
    if (!current || current.phase !== 'ringing-in') return;
    let stream: MediaStream;
    try {
      stream = await getMedia(current.kind);
    } catch (err) {
      toast.error(mediaFailureMessage(err, current.kind, 'answer'));
      return;
    }
    localRef.current = stream;
    setLocalStream(stream);
    setCall({ ...current, phase: 'connecting', cameraOff: stream.getVideoTracks().length === 0 });
    createPeer();
    try {
      await callApi(`/chat/calls/${current.callId}/accept`, { method: 'POST' });
    } catch (err: unknown) {
      emitCall('call:accept', { callId: current.callId });
      if (err instanceof Error) toast.error(err.message);
    }
    if (pendingOffer.current) {
      const offer = pendingOffer.current;
      pendingOffer.current = null;
      await applyOffer(offer);
    }
  }, [applyOffer, createPeer]);

  const rejectCall = useCallback(() => {
    const current = callRef.current;
    if (!current) return;
    emitCall('call:reject', { callId: current.callId });
    callApi(`/chat/calls/${current.callId}/reject`, { method: 'POST' }).catch(() => undefined);
    cleanup();
  }, [cleanup]);

  const hangup = useCallback(() => {
    cleanup(true);
  }, [cleanup]);

  const toggleMute = useCallback(() => {
    const stream = localRef.current;
    if (!stream) return;
    const enabled = stream.getAudioTracks().some((track) => track.enabled);
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !enabled;
    });
    setCall((prev) => (prev ? { ...prev, muted: enabled } : prev));
  }, []);

  const toggleCamera = useCallback(() => {
    const stream = localRef.current;
    const current = callRef.current;
    if (!stream || current?.kind !== 'video') return;
    const enabled = stream.getVideoTracks().some((track) => track.enabled);
    stream.getVideoTracks().forEach((track) => {
      track.enabled = !enabled;
    });
    setCall((prev) => (prev ? { ...prev, cameraOff: enabled } : prev));
  }, []);

  useEffect(() => {
    const offs = [
      onCallEvent('call:invite', (payload) => {
        const data = payload as {
          callId?: string;
          channelId?: string;
          kind?: CallKind;
          from?: CallPeer;
        };
        if (!data?.callId || !data.channelId || !data.from) return;
        if (callRef.current) return;
        const next: CallView = {
          callId: data.callId,
          channelId: data.channelId,
          kind: data.kind === 'video' ? 'video' : 'audio',
          phase: 'ringing-in',
          peer: {
            id: data.from.id,
            name: data.from.name || 'Incoming call',
            avatarUrl: data.from.avatarUrl,
          },
          muted: false,
          cameraOff: data.kind !== 'video',
        };
        callRef.current = next;
        setCall(next);
        notifyDesktop({
          title: data.kind === 'video' ? `${next.peer.name} is video calling` : `${next.peer.name} is calling`,
          body: 'Open Chat to answer',
          channelId: data.channelId,
        });
      }),
      onCallEvent('call:accept', async (payload) => {
        const callId = (payload as { callId?: string } | undefined)?.callId;
        const current = callRef.current;
        if (!current || current.callId !== callId || current.phase !== 'ringing-out') return;
        setCall({ ...current, phase: 'connecting' });
        try {
          await sendOffer();
        } catch {
          toast.error('Could not connect the call');
          cleanup(true);
        }
      }),
      onCallEvent('call:taken', (payload) => {
        const callId = (payload as { callId?: string } | undefined)?.callId;
        const current = callRef.current;
        if (current && current.callId === callId && current.phase === 'ringing-in') cleanup();
      }),
      onCallEvent('call:busy', (payload) => {
        const callId = (payload as { callId?: string } | undefined)?.callId;
        if (callRef.current?.callId !== callId) return;
        toast.error('They are busy on another call');
        cleanup();
      }),
      onCallEvent('call:hangup', (payload) => {
        const callId = (payload as { callId?: string } | undefined)?.callId;
        if (callRef.current?.callId !== callId) return;
        cleanup();
      }),
      onCallEvent('call:offer', async (payload) => {
        const data = payload as { callId?: string; sdp?: RTCSessionDescriptionInit };
        const current = callRef.current;
        if (!data?.sdp || !current || current.callId !== data.callId) return;
        if (!pcRef.current || current.phase === 'ringing-in') {
          pendingOffer.current = data.sdp;
          return;
        }
        try {
          await applyOffer(data.sdp);
        } catch {
          toast.error('Could not connect the call');
          cleanup(true);
        }
      }),
      onCallEvent('call:answer', async (payload) => {
        const data = payload as { callId?: string; sdp?: RTCSessionDescriptionInit };
        const pc = pcRef.current;
        if (!pc || !data?.sdp || callRef.current?.callId !== data.callId) return;
        try {
          await pc.setRemoteDescription(data.sdp);
          await drainIce(pc);
        } catch {
          toast.error('Could not connect the call');
          cleanup(true);
        }
      }),
      onCallEvent('call:ice', async (payload) => {
        const data = payload as { callId?: string; candidate?: RTCIceCandidateInit | null };
        if (callRef.current?.callId !== data?.callId || !data.candidate) return;
        const pc = pcRef.current;
        if (!pc || !pc.remoteDescription) {
          pendingIce.current.push(data.candidate);
          return;
        }
        try {
          await pc.addIceCandidate(data.candidate);
        } catch {
          /* ignore */
        }
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [applyOffer, cleanup, drainIce, sendOffer]);

  useEffect(() => {
    function onUnload() {
      if (callRef.current) emitCall('call:hangup', { callId: callRef.current.callId });
      stopStream(localRef.current);
      pcRef.current?.close();
    }
    window.addEventListener('beforeunload', onUnload);
    return () => window.removeEventListener('beforeunload', onUnload);
  }, []);

  useEffect(() => {
    if (!user && callRef.current) cleanup(true);
  }, [user, cleanup]);

  const value = useMemo<CallContextValue>(
    () => ({
      call,
      localStream,
      remoteStream,
      startCall,
      acceptCall,
      rejectCall,
      hangup,
      toggleMute,
      toggleCamera,
    }),
    [acceptCall, call, hangup, localStream, rejectCall, remoteStream, startCall, toggleCamera, toggleMute]
  );

  return <CallCtx.Provider value={value}>{children}</CallCtx.Provider>;
}

export function useChatCall() {
  const ctx = useContext(CallCtx);
  if (!ctx) throw new Error('useChatCall must be used inside CallProvider');
  return ctx;
}
