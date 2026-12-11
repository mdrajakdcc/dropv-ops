import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UserFace } from '../UserFace';
import { useChatCall } from '../../lib/CallProvider';

function MicIcon({ off }: { off?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      {off ? <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /> : null}
    </svg>
  );
}

function CamIcon({ off }: { off?: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3" y="7" width="12" height="10" rx="2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M15 10.5 21 7v10l-6-3.5" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      {off ? <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /> : null}
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 3h3l1.5 4-2 1.5a12 12 0 0 0 6 6L17 13l4 1.5V18a2 2 0 0 1-2 2A16 16 0 0 1 5 6a2 2 0 0 1 2-3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function formatElapsed(startedAt?: number) {
  if (!startedAt) return 'Connecting…';
  const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function useTicker(active: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [active]);
}

function useRingtone(play: boolean) {
  useEffect(() => {
    if (!play) return;
    const AudioCtx = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.value = 0.07;
    gain.connect(ctx.destination);
    let stopped = false;
    const beep = () => {
      if (stopped) return;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 520;
      osc.connect(gain);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
      window.setTimeout(beep, 1300);
    };
    void ctx.resume().then(beep);
    return () => {
      stopped = true;
      void ctx.close();
    };
  }, [play]);
}

export function CallOverlay() {
  const navigate = useNavigate();
  const { call, localStream, remoteStream, acceptCall, rejectCall, hangup, toggleMute, toggleCamera } =
    useChatCall();
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  useTicker(Boolean(call?.phase === 'active' || call?.phase === 'connecting'));
  useRingtone(call?.phase === 'ringing-in' || call?.phase === 'ringing-out');

  useEffect(() => {
    if (remoteVideo.current) remoteVideo.current.srcObject = remoteStream;
    if (remoteAudio.current) remoteAudio.current.srcObject = remoteStream;
  }, [remoteStream, call?.phase, call?.kind]);

  useEffect(() => {
    if (localVideo.current) localVideo.current.srcObject = localStream;
  }, [localStream]);

  if (!call) return null;

  const incoming = call.phase === 'ringing-in';
  const outgoing = call.phase === 'ringing-out';
  const live = call.phase === 'active' || call.phase === 'connecting';
  const video = call.kind === 'video';
  const status = incoming
    ? video
      ? 'Incoming video call'
      : 'Incoming audio call'
    : outgoing
      ? video
        ? 'Video calling…'
        : 'Calling…'
      : formatElapsed(call.startedAt);

  return (
    <div className={`chat-call${video && live ? ' is-video' : ''}`} role="dialog" aria-label="Call">
      {video && live && (
        <video ref={remoteVideo} className="chat-call-remote" autoPlay playsInline />
      )}
      {!video && <audio ref={remoteAudio} autoPlay />}
      <div className="chat-call-stage">
        {(!video || !remoteStream || incoming || outgoing) && (
          <div className="chat-call-person">
            <UserFace name={call.peer.name} src={call.peer.avatarUrl} size={112} />
            <strong>{call.peer.name}</strong>
            <span>{status}</span>
          </div>
        )}
        {video && live && (
          <div className="chat-call-caption">
            <strong>{call.peer.name}</strong>
            <span>{status}</span>
          </div>
        )}
        {video && localStream && !call.cameraOff && (
          <video ref={localVideo} className="chat-call-self" autoPlay playsInline muted />
        )}
        <div className="chat-call-actions">
          {incoming ? (
            <>
              <button type="button" className="chat-call-btn is-down" onClick={() => rejectCall()}>
                <PhoneIcon />
                Decline
              </button>
              <button
                type="button"
                className="chat-call-btn is-up"
                onClick={() => {
                  void acceptCall();
                  if (call.channelId) navigate(`/chat/${call.channelId}`);
                }}
              >
                <PhoneIcon />
                Accept
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className={`chat-call-btn${call.muted ? ' is-off' : ''}`}
                onClick={() => toggleMute()}
              >
                <MicIcon off={call.muted} />
                {call.muted ? 'Unmute' : 'Mute'}
              </button>
              {video && (
                <button
                  type="button"
                  className={`chat-call-btn${call.cameraOff ? ' is-off' : ''}`}
                  onClick={() => toggleCamera()}
                >
                  <CamIcon off={call.cameraOff} />
                  {call.cameraOff ? 'Camera' : 'Stop cam'}
                </button>
              )}
              <button type="button" className="chat-call-btn is-down" onClick={() => hangup()}>
                <PhoneIcon />
                End
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
