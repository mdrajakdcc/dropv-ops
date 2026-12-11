export type DesktopNotifyPayload = {
  title: string;
  body: string;
  channelId?: string;
  messageId?: string;
};

type DropvDesktopBridge = {
  notify: (payload: DesktopNotifyPayload) => void;
  setBadge: (count: number) => void;
  openExternal: (url: string) => void;
  isWindowActive?: () => Promise<boolean>;
  onNavigate: (cb: (path: string) => void) => () => void;
  onResume?: (cb: () => void) => () => void;
  platform?: string;
};

declare global {
  interface Window {
    dropvDesktop?: DropvDesktopBridge;
  }
}

export function isDesktopApp() {
  if (typeof window === 'undefined') return false;
  // Only the Electron preload bridge counts. Cursor / VS Code Simple Browser
  // (and other Electron-hosted tabs) also have "Electron" in the user agent,
  // which would incorrectly hide Ops and show the chat shell.
  return Boolean(window.dropvDesktop);
}

export function opsOrigin() {
  return window.location.origin.replace(/\/$/, '');
}

export function openOpsLink(path: string) {
  const href = path.startsWith('http') ? path : `${opsOrigin()}${path.startsWith('/') ? path : `/${path}`}`;
  if (window.dropvDesktop?.openExternal) {
    window.dropvDesktop.openExternal(href);
    return true;
  }
  return false;
}

const recentChannelNotify = new Map<string, number>();

export function isViewingChatChannel(channelId?: string) {
  if (!channelId || typeof window === 'undefined') return false;
  const path = window.location.pathname.replace(/\/+$/, '');
  return path === `/chat/${channelId}`;
}

export async function notifyDesktop(payload: DesktopNotifyPayload) {
  if (!window.dropvDesktop?.notify) return;
  const dedupeKey = payload.channelId || payload.messageId || payload.title || 'chat';
  const now = Date.now();
  if (now - (recentChannelNotify.get(dedupeKey) || 0) < 4500) return;
  recentChannelNotify.set(dedupeKey, now);

  if (isViewingChatChannel(payload.channelId)) {
    try {
      const active = window.dropvDesktop.isWindowActive
        ? await Promise.race([
            window.dropvDesktop.isWindowActive(),
            new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 400)),
          ])
        : !document.hidden && document.hasFocus();
      if (active) return;
    } catch {
      /* still notify when minimized / unfocused */
    }
  }
  window.dropvDesktop.notify(payload);
  window.dispatchEvent(new CustomEvent('dropv:chat-notify', { detail: payload }));
}

export function setDesktopBadge(count: number) {
  if (!window.dropvDesktop?.setBadge) return;
  window.dropvDesktop.setBadge(count);
}
