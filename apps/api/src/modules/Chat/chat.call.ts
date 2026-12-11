export type CallKind = 'audio' | 'video';

export type IceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export type ActiveCall = {
  callId: string;
  channelId: string;
  kind: CallKind;
  fromId: string;
  participantIds: string[];
  acceptedBy?: string;
  timer?: ReturnType<typeof setTimeout>;
};

const calls = new Map<string, ActiveCall>();
const byUser = new Map<string, string>();

export function listIceServers(): IceServer[] {
  const servers: IceServer[] = [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  ];
  const turnUrls = (process.env.WEBRTC_TURN_URLS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const username = process.env.WEBRTC_TURN_USERNAME || '';
  const credential = process.env.WEBRTC_TURN_CREDENTIAL || '';
  if (turnUrls.length && username && credential) {
    servers.push({ urls: turnUrls, username, credential });
  }
  return servers;
}

export function getCall(callId: string) {
  return calls.get(callId);
}

export function callForUser(userId: string) {
  const callId = byUser.get(userId);
  return callId ? calls.get(callId) : undefined;
}

export function createCall(input: {
  callId: string;
  channelId: string;
  kind: CallKind;
  fromId: string;
  participantIds: string[];
  timeoutMs?: number;
  onTimeout?: (call: ActiveCall) => void;
}) {
  const call: ActiveCall = {
    callId: input.callId,
    channelId: input.channelId,
    kind: input.kind,
    fromId: input.fromId,
    participantIds: [...new Set(input.participantIds)],
  };
  calls.set(call.callId, call);
  for (const id of call.participantIds) byUser.set(id, call.callId);
  call.timer = setTimeout(() => {
    const current = calls.get(call.callId);
    if (!current || current.acceptedBy) return;
    input.onTimeout?.(current);
    endCall(call.callId);
  }, input.timeoutMs || 45_000);
  return call;
}

export function markAccepted(callId: string, userId: string) {
  const call = calls.get(callId);
  if (!call) return;
  call.acceptedBy = userId;
  if (call.timer) {
    clearTimeout(call.timer);
    call.timer = undefined;
  }
  return call;
}

export function keepParticipants(callId: string, ids: string[]) {
  const call = calls.get(callId);
  if (!call) return;
  const keep = new Set(ids);
  for (const id of call.participantIds) {
    if (!keep.has(id) && byUser.get(id) === callId) byUser.delete(id);
  }
  call.participantIds = call.participantIds.filter((id) => keep.has(id));
  return call;
}

export function dropParticipant(callId: string, userId: string) {
  const call = calls.get(callId);
  if (!call) return;
  call.participantIds = call.participantIds.filter((id) => id !== userId);
  if (byUser.get(userId) === callId) byUser.delete(userId);
  const others = call.participantIds.filter((id) => id !== call.fromId);
  if (!others.length && !call.acceptedBy) return endCall(callId);
  return call;
}

export function endCall(callId: string) {
  const call = calls.get(callId);
  if (!call) return;
  if (call.timer) clearTimeout(call.timer);
  calls.delete(callId);
  for (const id of call.participantIds) {
    if (byUser.get(id) === callId) byUser.delete(id);
  }
  return call;
}
