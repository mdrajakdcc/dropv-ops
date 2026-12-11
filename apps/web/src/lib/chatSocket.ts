import { io, type Socket } from 'socket.io-client';
import { getAccessToken } from '../api';

type ChatHandler = (payload: unknown) => void;

const SOCKET_EVENTS = [
  'connect',
  'disconnect',
  'connect_error',
  'message:new',
  'message:updated',
  'message:deleted',
  'reaction:updated',
  'channel:updated',
  'presence:updated',
  'unread:changed',
  'chat:notify',
  'feed:new',
  'feed:comment',
  'feed:comment-deleted',
  'feed:deleted',
  'feed:avatar',
  'feed:profile',
  'feed:notify',
  'feed:reaction',
  'call:invite',
  'call:accept',
  'call:taken',
  'call:busy',
  'call:hangup',
  'call:offer',
  'call:answer',
  'call:ice',
] as const;

const listeners = new Map<string, Set<ChatHandler>>();
let socket: Socket | null = null;

function socketUrl() {
  const api = import.meta.env.VITE_API_URL;
  if (api && /^https?:\/\//i.test(api)) {
    try {
      return new URL(api).origin;
    } catch {
      /* fall through */
    }
  }
  return window.location.origin;
}

function emitLocal(event: string, payload?: unknown) {
  const set = listeners.get(event);
  if (!set) return;
  for (const handler of set) {
    try {
      handler(payload);
    } catch {
      /* ignore subscriber errors */
    }
  }
}

function bindSocket(sock: Socket) {
  sock.on('connect', () => emitLocal('connect'));
  sock.on('disconnect', (reason) => emitLocal('disconnect', reason));
  sock.on('connect_error', (err) => emitLocal('connect_error', err));
  for (const event of SOCKET_EVENTS) {
    if (event === 'connect' || event === 'disconnect' || event === 'connect_error') continue;
    sock.on(event, (payload?: unknown) => emitLocal(event, payload));
  }
}

export function onChatEvent(event: string, handler: ChatHandler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function getChatSocket() {
  return socket;
}

export function connectChatSocket() {
  const token = getAccessToken();
  if (!token) return null;
  if (socket) {
    socket.auth = { token };
    if (!socket.connected) socket.connect();
    return socket;
  }
  socket = io(socketUrl(), {
    path: '/socket.io',
    auth: { token },
    transports: ['websocket', 'polling'],
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 800,
    reconnectionDelayMax: 5000,
    timeout: 20000,
    autoConnect: true,
  });
  bindSocket(socket);
  return socket;
}

export function disconnectChatSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

export function waitForChatSocket(ms = 5000) {
  const sock = connectChatSocket();
  if (!sock) return Promise.resolve(null);
  if (sock.connected) return Promise.resolve(sock);
  return new Promise<NonNullable<ReturnType<typeof connectChatSocket>>>((resolve) => {
    const timer = window.setTimeout(() => {
      sock.off('connect', onConnect);
      resolve(sock.connected ? sock : null);
    }, ms);
    const onConnect = () => {
      window.clearTimeout(timer);
      resolve(sock);
    };
    sock.once('connect', onConnect);
  });
}

export function emitChat(event: string, payload?: unknown, ack?: (res: unknown) => void) {
  const sock = connectChatSocket();
  if (!sock) return false;
  if (ack) sock.emit(event, payload, ack);
  else sock.emit(event, payload);
  return true;
}

export function joinChatChannel(channelId: string) {
  if (!channelId) return;
  const sock = connectChatSocket();
  sock?.emit('channel:join', channelId);
}

export function reconnectChatSocket() {
  const token = getAccessToken();
  if (!token) {
    disconnectChatSocket();
    return null;
  }
  if (socket) {
    socket.auth = { token };
    if (socket.connected) return socket;
    socket.connect();
    return socket;
  }
  return connectChatSocket();
}
