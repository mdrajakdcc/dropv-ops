import type { Server as HttpServer } from 'http';
import jwt, { type Algorithm } from 'jsonwebtoken';
import { Server } from 'socket.io';
import { getAllowedOrigins } from '../../config/security';
import { logger } from '../../core/logger';
import type { Decoded } from '../../utils/jwt';
import { ChatMember } from './chat.model';
import { touchPresence } from './chat.service';
import { notifyUser } from '../Notifications/notification.service';

let io: Server | null = null;

export function getChatIo() {
  return io;
}

export function userRoom(userId: string) {
  return `user:${userId}`;
}

export function channelRoom(channelId: string) {
  return `channel:${channelId}`;
}

function extractBearer(raw?: string | string[]) {
  const header = Array.isArray(raw) ? raw[0] : raw;
  if (!header) return;
  let v = header.trim();
  if (/^bearer\s/i.test(v)) v = v.replace(/^bearer\s/i, '').trim();
  return v || undefined;
}

export function attachChatSocket(httpServer: HttpServer) {
  io = new Server(httpServer, {
    path: '/socket.io',
    cors: {
      origin: (origin, cb) => {
        const allowed = getAllowedOrigins();
        if (!origin || allowed.includes(origin) || allowed.includes('*')) {
          return cb(null, true);
        }
        try {
          const host = new URL(origin).hostname;
          if (host === 'localhost' || host === '127.0.0.1') return cb(null, true);
          if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(host)) return cb(null, true);
        } catch {
          /* fall through */
        }
        cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
    },
  });

  io.use((socket, next) => {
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

  io.on('connection', async (socket) => {
    const userId = String(socket.data.userId || '');
    if (!userId) {
      socket.disconnect(true);
      return;
    }
    socket.join(userRoom(userId));
    try {
      await touchPresence(userId);
      const memberships = await ChatMember.find({ userId }).select('channelId');
      for (const m of memberships) {
        socket.join(channelRoom(m.channelId.toString()));
      }
    } catch (err) {
      logger.warn('[chat-socket] failed to join rooms', err);
    }

    socket.on('channel:join', async (channelId: unknown) => {
      if (typeof channelId !== 'string' || !channelId) return;
      const member = await ChatMember.findOne({ channelId, userId }).select('_id');
      if (member) socket.join(channelRoom(channelId));
    });

    socket.on('channel:leave', (channelId: unknown) => {
      if (typeof channelId !== 'string' || !channelId) return;
      socket.leave(channelRoom(channelId));
    });
  });

  logger.info('Chat Socket.IO attached');
}

export function emitToChannel(channelId: string, event: string, payload: unknown) {
  io?.to(channelRoom(channelId)).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  if (!io || !userId) return;
  io.to(userRoom(String(userId))).emit(event, payload);
}

export async function emitToChannelMembers(
  channelId: string,
  event: string,
  payload: unknown,
  exceptUserId?: string
) {
  const members = await ChatMember.find({ channelId }).select('userId');
  for (const m of members) {
    const id = m.userId.toString();
    if (exceptUserId && id === exceptUserId) continue;
    emitToUser(id, event, payload);
  }
}

export async function notifyChatRecipients(opts: {
  channelId: string;
  channelType: string;
  channelName?: string | null;
  authorId: string;
  authorName: string;
  messageId: string;
  preview: string;
  mentions: string[];
}) {
  const members = await ChatMember.find({ channelId: opts.channelId }).select('userId hiddenAt');
  const mentionSet = new Set(opts.mentions);
  const preview = opts.preview.slice(0, 140);
  const channelLabel =
    opts.channelType === 'dm' ? opts.authorName : `#${opts.channelName || 'chat'}`;
  for (const m of members) {
    const userId = m.userId.toString();
    if (userId === opts.authorId) continue;
    if (m.hiddenAt && opts.channelType !== 'dm') continue;
    emitToUser(userId, 'unread:changed', { channelId: opts.channelId });
    const mentioned = mentionSet.has(userId);
    const isDm = opts.channelType === 'dm';
    const title = mentioned
      ? `${opts.authorName} mentioned you in ${channelLabel}`
      : isDm
        ? `${opts.authorName} sent you a message`
        : `${opts.authorName} in ${channelLabel}`;
    emitToUser(userId, 'chat:notify', {
      title,
      body: preview,
      channelId: opts.channelId,
      messageId: opts.messageId,
    });
    if (isDm || mentioned) {
      await notifyUser({
        userId,
        title,
        body: preview,
        link: `/chat/${opts.channelId}`,
        meta: { channelId: opts.channelId, messageId: opts.messageId },
      }).catch(() => undefined);
    }
  }
}
