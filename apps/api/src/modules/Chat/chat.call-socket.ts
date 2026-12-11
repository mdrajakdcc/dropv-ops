import type { Server as HttpServer } from 'http';
import jwt, { type Algorithm } from 'jsonwebtoken';
import { Server, type Socket } from 'socket.io';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';
import type { Decoded } from '../../utils/jwt';
import { ChatChannel, ChatMember } from './chat.model';
import { User } from '../Users/user.model';
import { avatarUrlForUploadId } from '../Users/avatar';
import {
  callForUser,
  createCall,
  dropParticipant,
  endCall,
  getCall,
  keepParticipants,
  listIceServers,
  markAccepted,
  type CallKind,
} from './chat.call';

let callIo: Server | null = null;

export function getCallIo() {
  return callIo;
}

function userRoom(userId: string) {
  return `user:${userId}`;
}

function extractBearer(raw?: string | string[]) {
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header) return;
  let v = header.trim();
  if (/^bearer\s/i.test(v)) v = v.replace(/^bearer\s/i, '').trim();
  return v || undefined;
}

function originAllowed(origin?: string) {
  if (!origin) return true;
  try {
    const host = new URL(origin).hostname;
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
    if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host)) return true;
  } catch {
    return false;
  }
  const extra = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return extra.includes(origin) || extra.includes('*');
}

export function attachCallSocket(httpServer: HttpServer) {
  callIo = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        if (originAllowed(origin)) return cb(null, true);
        cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    },
  });

  callIo.use((socket, next) => {
    try {
      const token =
        (socket.handshake.auth as { token?: string } | undefined)?.token ||
        extractBearer(socket.handshake.headers.authorization);
      if (!token) return next(new Error('unauthorized'));
      const algorithms = [(process.env.JWT_ALG || 'HS256') as Algorithm];
      const secret = process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || '';
      const payload = jwt.verify(token, secret, { algorithms }) as Decoded;
      if (!payload?.id) return next(new Error('unauthorized'));
      socket.data.userId = payload.id;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  callIo.on('connection', (socket) => {
    const userId = String(socket.data.userId || '');
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    socket.join(userRoom(userId));
    logger.info('[call] connected', { userId, sockets: callIo?.sockets.sockets.size });
    bindCallHandlers(socket, userId);
    socket.on('disconnect', () => {
      const room = callIo?.sockets.adapter.rooms.get(userRoom(userId));
      if (room && room.size > 0) return;
      const active = callForUser(userId);
      if (!active) return;
      const ended = endCall(active.callId);
      if (!ended) return;
      for (const id of ended.participantIds) {
        if (id === userId) continue;
        emitCallToUser(id, 'call:hangup', { callId: ended.callId, reason: 'disconnect' });
      }
    });
  });

  logger.info('Call Socket.IO attached');
}

export function emitCallToUser(userId: string, event: string, payload: unknown) {
  if (!callIo || !userId) return;
  callIo.to(userRoom(String(userId))).emit(event, payload);
}

export function isCallUserConnected(userId: string) {
  const room = callIo?.sockets.adapter.rooms.get(userRoom(String(userId)));
  return Boolean(room && room.size > 0);
}

export async function startChatCall(input: {
  userId: string;
  callId: string;
  channelId: string;
  kind: CallKind;
}) {
  if (callForUser(input.userId) || getCall(input.callId)) {
    throw new HttpException(409, 'busy', 'You are already in a call');
  }
  const member = await ChatMember.findOne({ channelId: input.channelId, userId: input.userId }).select('_id');
  if (!member) {
    throw new HttpException(403, 'forbidden', 'Not a member of this conversation');
  }
  const members = await ChatMember.find({ channelId: input.channelId }).select('userId');
  const others = members.map((row) => row.userId.toString()).filter((id) => id !== input.userId);
  if (!others.length) {
    throw new HttpException(400, 'no_peer', 'There is nobody else in this conversation to call');
  }
  const targets = others.filter((id) => !callForUser(id));
  if (!targets.length) {
    throw new HttpException(409, 'busy', 'They are busy on another call');
  }
  const online = targets.filter((id) => isCallUserConnected(id));
  if (!online.length) {
    throw new HttpException(
      409,
      'offline',
      'They are not on the call server. Open Chat on the other PC and keep it connected.'
    );
  }
  const caller = await User.findById(input.userId).select('name avatarUploadId');
  const from = {
    id: input.userId,
    name: caller?.name || 'Someone',
    avatarUrl: await avatarUrlForUploadId(caller?.avatarUploadId),
  };
  const channel = await ChatChannel.findById(input.channelId).select('type name');
  createCall({
    callId: input.callId,
    channelId: input.channelId,
    kind: input.kind,
    fromId: input.userId,
    participantIds: [input.userId, ...targets],
    onTimeout: (expired) => {
      for (const id of expired.participantIds) {
        emitCallToUser(id, 'call:hangup', { callId: expired.callId, reason: 'timeout' });
      }
    },
  });
  const invite = {
    callId: input.callId,
    channelId: input.channelId,
    kind: input.kind,
    from,
    channelName: channel?.name || '',
  };
  for (const id of targets) {
    emitCallToUser(id, 'call:invite', invite);
  }
  logger.info('[call] ringing', {
    from: input.userId,
    targets,
    online,
    channelId: input.channelId,
    kind: input.kind,
  });
  return { iceServers: listIceServers(), onlineCount: online.length, targetIds: targets };
}

export function acceptChatCall(userId: string, callId: string) {
  const call = getCall(callId);
  if (!call || !call.participantIds.includes(userId) || call.fromId === userId) {
    throw new HttpException(404, 'not_found', 'Call not found');
  }
  if (call.acceptedBy && call.acceptedBy !== userId) {
    throw new HttpException(409, 'busy', 'This call was already answered');
  }
  markAccepted(callId, userId);
  const dropped = call.participantIds.filter((id) => id !== userId && id !== call.fromId);
  keepParticipants(callId, [call.fromId, userId]);
  for (const id of dropped) {
    emitCallToUser(id, 'call:hangup', { callId, reason: 'taken' });
  }
  emitCallToUser(call.fromId, 'call:accept', { callId, userId });
  emitCallToUser(userId, 'call:taken', { callId });
  return call;
}

export function rejectChatCall(userId: string, callId: string) {
  const call = getCall(callId);
  if (!call || !call.participantIds.includes(userId) || call.acceptedBy) {
    throw new HttpException(404, 'not_found', 'Call not found');
  }
  dropParticipant(callId, userId);
  callIo?.to(userRoom(userId)).emit('call:hangup', { callId, reason: 'rejected' });
  if (!getCall(callId)) {
    emitCallToUser(call.fromId, 'call:hangup', { callId, reason: 'rejected' });
  }
}

export function hangupChatCall(userId: string, callId: string) {
  const call = getCall(callId);
  if (!call || !call.participantIds.includes(userId)) {
    throw new HttpException(404, 'not_found', 'Call not found');
  }
  const ended = endCall(callId);
  if (!ended) return;
  for (const id of ended.participantIds) {
    emitCallToUser(id, 'call:hangup', { callId, reason: 'hangup' });
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function asCallKind(value: unknown): CallKind | null {
  return value === 'audio' || value === 'video' ? value : null;
}

function ack(fn: unknown, payload: Record<string, unknown>) {
  if (typeof fn === 'function') (fn as (data: Record<string, unknown>) => void)(payload);
}

function bindCallHandlers(socket: Socket, userId: string) {
  socket.on('call:invite', async (raw: unknown, done?: unknown) => {
    try {
      const payload = asRecord(raw);
      const callId = typeof payload?.callId === 'string' ? payload.callId.trim() : '';
      const channelId = typeof payload?.channelId === 'string' ? payload.channelId.trim() : '';
      const kind = asCallKind(payload?.kind);
      if (!callId || !channelId || !kind) {
        ack(done, { ok: false, error: 'invalid_call' });
        return;
      }
      const result = await startChatCall({ userId, callId, channelId, kind });
      ack(done, { ok: true, iceServers: result.iceServers });
    } catch (err) {
      const error = err instanceof HttpException ? err.key : 'failed';
      ack(done, { ok: false, error });
    }
  });

  socket.on('call:accept', (raw: unknown) => {
    const callId = typeof asRecord(raw)?.callId === 'string' ? String(asRecord(raw)?.callId) : '';
    try {
      acceptChatCall(userId, callId);
    } catch {
      /* ignore */
    }
  });

  socket.on('call:reject', (raw: unknown) => {
    const callId = typeof asRecord(raw)?.callId === 'string' ? String(asRecord(raw)?.callId) : '';
    try {
      rejectChatCall(userId, callId);
    } catch {
      /* ignore */
    }
  });

  socket.on('call:hangup', (raw: unknown) => {
    const callId = typeof asRecord(raw)?.callId === 'string' ? String(asRecord(raw)?.callId) : '';
    try {
      hangupChatCall(userId, callId);
    } catch {
      /* ignore */
    }
  });

  const relay = (event: 'call:offer' | 'call:answer' | 'call:ice') => (raw: unknown) => {
    const payload = asRecord(raw);
    const callId = typeof payload?.callId === 'string' ? payload.callId : '';
    const call = getCall(callId);
    if (!call || !call.participantIds.includes(userId)) return;
    for (const id of call.participantIds) {
      if (id === userId) continue;
      emitCallToUser(id, event, payload);
    }
  };
  socket.on('call:offer', relay('call:offer'));
  socket.on('call:answer', relay('call:answer'));
  socket.on('call:ice', relay('call:ice'));
}
