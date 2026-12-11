import { io, type Socket } from 'socket.io-client';
import { api, getAccessToken } from '../api';

type CallHandler = (payload: unknown) => void;

const CALL_EVENTS = [
  'call:invite',
  'call:accept',
  'call:taken',
  'call:busy',
  'call:hangup',
  'call:offer',
  'call:answer',
  'call:ice',
] as const;

const listeners = new Map<string, Set<CallHandler>>();
let socket: Socket | null = null;
let callOrigin = '';

function emitLocal(event: string, payload?: unknown) {
  const set = listeners.get(event);
  if (!set) return;
  for (const handler of set) {
    try {
      handler(payload);
    } catch {
      /* ignore */
    }
  }
}

function bindSocket(sock: Socket) {
  sock.on('connect', () => emitLocal('connect'));
  sock.on('disconnect', (reason) => emitLocal('disconnect', reason));
  sock.on('connect_error', (err) => emitLocal('connect_error', err));
  for (const event of CALL_EVENTS) {
    sock.on(event, (payload?: unknown) => emitLocal(event, payload));
  }
}

export function onCallEvent(event: string, handler: CallHandler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event)!.add(handler);
  return () => listeners.get(event)?.delete(handler);
}

export function getCallServerUrl() {
  return callOrigin;
}

export async function loadCallConfig() {
  const fromEnv = String(import.meta.env.VITE_CALL_URL || '').trim().replace(/\/$/, '');
  if (fromEnv) {
    callOrigin = fromEnv;
    return callOrigin;
  }
  try {
    const res = await api<{ data?: { url?: string } }>('/chat/call-config');
    callOrigin = String(res.data?.url || '').replace(/\/$/, '');
  } catch {
    callOrigin = '';
  }
  return callOrigin;
}

export function connectCallSocket() {
  const token = getAccessToken();
  if (!token || !callOrigin) return null;
  if (socket) {
    socket.auth = { token };
    if (!socket.connected) socket.connect();
    return socket;
  }
  socket = io(callOrigin, {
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

export function disconnectCallSocket() {
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}

export async function ensureCallSocket() {
  await loadCallConfig();
  if (!callOrigin) return null;
  const sock = connectCallSocket();
  if (!sock) return null;
  if (sock.connected) return sock;
  return new Promise<Socket | null>((resolve) => {
    const timer = window.setTimeout(() => {
      sock.off('connect', onConnect);
      resolve(sock.connected ? sock : null);
    }, 5000);
    const onConnect = () => {
      window.clearTimeout(timer);
      resolve(sock);
    };
    sock.once('connect', onConnect);
  });
}

export function emitCall(event: string, payload?: unknown, ack?: (res: unknown) => void) {
  const sock = connectCallSocket();
  if (!sock) return false;
  if (ack) sock.emit(event, payload, ack);
  else sock.emit(event, payload);
  return true;
}

export async function callApi<T = unknown>(
  path: string,
  options: { method?: string; json?: unknown } = {}
): Promise<T> {
  if (!callOrigin) await loadCallConfig();
  const base = callOrigin;
  if (!base) {
    throw new Error('Call server URL is not set. Add VITE_CALL_URL=http://192.168.1.213:4101 to .env');
  }
  const headers: Record<string, string> = {};
  if (options.json !== undefined) headers['Content-Type'] = 'application/json';
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${base}/api/v1${path.startsWith('/') ? path : `/${path}`}`, {
    method: options.method || 'GET',
    credentials: 'include',
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { message?: string }).message || `Call server failed (${res.status})`);
  }
  return data as T;
}

export function reconnectCallSocket() {
  if (!getAccessToken()) {
    disconnectCallSocket();
    return null;
  }
  void loadCallConfig().then(() => connectCallSocket());
  return socket;
}
