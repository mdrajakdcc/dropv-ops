import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, can } from '../api';
import { useAuth } from '../auth';

export type NotificationItem = {
  _id: string;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt: string;
};

export type NotificationsListData = {
  items: NotificationItem[];
  total: number;
  page: number;
  limit: number;
  unreadCount: number;
};

export const NOTIFICATIONS_CHANGED = 'dropv:notifications-changed';

export function emitNotificationsChanged() {
  window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
}

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return d.toLocaleDateString();
}

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);

  const allowed = can(user, 'notifications:read');

  const refreshBadge = useCallback(async () => {
    if (!allowed) return;
    try {
      const res = await api<{ data: NotificationsListData }>(
        '/notifications?read=false&limit=1&page=1'
      );
      setUnreadCount(res.data.unreadCount ?? 0);
    } catch {
      /* ignore */
    }
  }, [allowed]);

  const loadPreview = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    try {
      const res = await api<{ data: NotificationsListData }>(
        '/notifications?read=false&limit=5&page=1'
      );
      setItems(res.data.items || []);
      setUnreadCount(res.data.unreadCount ?? 0);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [allowed]);

  useEffect(() => {
    if (!allowed) return;
    refreshBadge().catch(() => undefined);
    const id = window.setInterval(() => {
      refreshBadge().catch(() => undefined);
    }, 60_000);
    const onChanged = () => {
      refreshBadge().catch(() => undefined);
    };
    window.addEventListener(NOTIFICATIONS_CHANGED, onChanged);
    return () => {
      window.clearInterval(id);
      window.removeEventListener(NOTIFICATIONS_CHANGED, onChanged);
    };
  }, [allowed, refreshBadge]);

  useEffect(() => {
    if (!open) return;
    loadPreview().catch(() => undefined);
  }, [open, loadPreview]);

  useEffect(() => {
    if (!open) return;
    function onDocClick(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!allowed) return null;

  async function markRead(id: string) {
    await api(`/notifications/${id}/read`, { method: 'POST' });
    emitNotificationsChanged();
  }

  async function handleItemClick(n: NotificationItem) {
    setOpen(false);
    if (!n.read) {
      try {
        await markRead(n._id);
      } catch {
        /* still navigate */
      }
    }
    if (n.link) navigate(n.link);
    else navigate('/notifications');
  }

  async function handleMarkAll() {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems([]);
      setUnreadCount(0);
      emitNotificationsChanged();
    } catch {
      /* ignore */
    }
  }

  const badge = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <div className="notif-bell" ref={rootRef}>
      <button
        type="button"
        className="notif-bell-btn"
        aria-label={unreadCount ? `${unreadCount} unread notifications` : 'Notifications'}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 3a6 6 0 0 0-6 6v2.3c0 .7-.2 1.4-.6 2L4.2 15.6c-.5.7 0 1.7.9 1.7h13.8c.9 0 1.4-1 .9-1.7L18.6 13.3c-.4-.6-.6-1.3-.6-2V9a6 6 0 0 0-6-6Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 18.5a2.5 2.5 0 0 0 5 0"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
        {unreadCount > 0 && <span className="notif-bell-badge">{badge}</span>}
      </button>

      {open && (
        <div className="notif-dropdown" role="menu">
          <div className="notif-dropdown-head">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button type="button" className="secondary btn-compact" onClick={handleMarkAll}>
                Mark all read
              </button>
            )}
          </div>
          <div className="notif-dropdown-list">
            {loading && <p className="muted notif-dropdown-empty">Loading…</p>}
            {!loading && !items.length && (
              <p className="muted notif-dropdown-empty">No unread notifications</p>
            )}
            {!loading &&
              items.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  className="notif-dropdown-item"
                  role="menuitem"
                  onClick={() => handleItemClick(n)}
                >
                  <span className="notif-dropdown-title">{n.title}</span>
                  <span className="notif-dropdown-body">{n.body}</span>
                  <span className="muted notif-dropdown-when">{formatWhen(n.createdAt)}</span>
                </button>
              ))}
          </div>
          <div className="notif-dropdown-foot">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              View all
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
