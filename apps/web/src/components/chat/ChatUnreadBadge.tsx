import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { CHAT_UNREAD_CHANGED } from './types';
import { setDesktopBadge } from '../../lib/desktop';

export function ChatUnreadBadge() {
  const [count, setCount] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ data: { count: number } }>('/chat/unread-count');
      const next = res.data?.count || 0;
      setCount(next);
      setDesktopBadge(next);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => undefined);
    const id = window.setInterval(() => {
      refresh().catch(() => undefined);
    }, 15_000);
    const onChanged = () => {
      refresh().catch(() => undefined);
    };
    window.addEventListener(CHAT_UNREAD_CHANGED, onChanged);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(CHAT_UNREAD_CHANGED, onChanged);
    };
  }, [refresh]);

  if (!count) return null;
  return <span className="chat-nav-badge">{count > 99 ? '99+' : count}</span>;
}
