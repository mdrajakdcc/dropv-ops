import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import {
  emitNotificationsChanged,
  NOTIFICATIONS_CHANGED,
  NotificationItem,
  NotificationsListData,
} from '../components/NotificationBell';
import { toast } from '../components/Toast';

const PAGE_SIZE = 20;

function formatWhen(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function NotificationsPage() {
  const navigate = useNavigate();

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [readFilter, setReadFilter] = useState<'all' | 'true' | 'false'>('all');
  const [query, setQuery] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [appliedQ, setAppliedQ] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
        read: readFilter,
      });
      if (appliedQ.trim()) params.set('q', appliedQ.trim());
      if (from) params.set('from', from);
      if (to) params.set('to', to);

      const res = await api<{ data: NotificationsListData }>(`/notifications?${params}`);
      setItems(res.data.items || []);
      setTotal(res.data.total ?? 0);
      setUnreadCount(res.data.unreadCount ?? 0);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, [page, readFilter, appliedQ, from, to]);

  useEffect(() => {
    load().catch(console.error);
  }, [load]);

  useEffect(() => {
    function onChanged() {
      load().catch(console.error);
    }
    window.addEventListener(NOTIFICATIONS_CHANGED, onChanged);
    return () => window.removeEventListener(NOTIFICATIONS_CHANGED, onChanged);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const pageSafe = Math.min(page, totalPages);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  async function markRead(id: string) {
    setBusyId(id);
    try {
      await api(`/notifications/${id}/read`, { method: 'POST' });
      emitNotificationsChanged();
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to mark as read');
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setBusyId('all');
    try {
      await api('/notifications/read-all', { method: 'POST' });
      toast.success('All notifications marked as read');
      emitNotificationsChanged();
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Failed to mark all as read');
    } finally {
      setBusyId(null);
    }
  }

  async function handleRowClick(n: NotificationItem) {
    if (!n.read) {
      try {
        await api(`/notifications/${n._id}/read`, { method: 'POST' });
        emitNotificationsChanged();
      } catch {
        /* still navigate */
      }
    }
    if (n.link) navigate(n.link);
  }

  function applySearch(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedQ(query);
  }

  function resetFilters() {
    setReadFilter('all');
    setQuery('');
    setAppliedQ('');
    setFrom('');
    setTo('');
    setPage(1);
  }

  return (
    <div className="admin-page notifications-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Inbox</p>
          <h1 className="adm-title">Notifications</h1>
          <p className="adm-sub">
            {unreadCount} unread · {total} matching current filters
          </p>
        </div>
        <div className="adm-header-actions">
          <button
            type="button"
            className="secondary btn-compact"
            onClick={() => load()}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <button
            type="button"
            className="btn-compact"
            onClick={markAllRead}
            disabled={busyId === 'all' || unreadCount === 0}
          >
            Mark all read
          </button>
        </div>
      </header>

      <form className="adm-toolbar notif-filters" onSubmit={applySearch}>
        <select
          value={readFilter}
          onChange={(e) => {
            setReadFilter(e.target.value as 'all' | 'true' | 'false');
            setPage(1);
          }}
          aria-label="Read status"
        >
          <option value="all">All</option>
          <option value="false">Unread</option>
          <option value="true">Read</option>
        </select>
        <input
          className="adm-search"
          type="search"
          placeholder="Search title or body…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search notifications"
        />
        <label className="notif-date-field">
          <span className="muted">From</span>
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className="notif-date-field">
          <span className="muted">To</span>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setPage(1);
            }}
          />
        </label>
        <button type="submit" className="secondary btn-compact">
          Search
        </button>
        <button type="button" className="secondary btn-compact" onClick={resetFilters}>
          Reset
        </button>
      </form>

      <div className="adm-table-wrap notif-table-wrap">
        {loading && !items.length ? (
          <p className="muted" style={{ padding: '1rem' }}>
            Loading…
          </p>
        ) : !items.length ? (
          <p className="muted" style={{ padding: '1rem' }}>
            No notifications match these filters.
          </p>
        ) : (
          <ul className="notif-list">
            {items.map((n) => (
              <li key={n._id} className={`notif-row ${n.read ? 'is-read' : 'is-unread'}`}>
                <button
                  type="button"
                  className="notif-row-main"
                  onClick={() => handleRowClick(n)}
                >
                  <span className="notif-row-title">{n.title}</span>
                  <span className="notif-row-body">{n.body}</span>
                  <span className="muted notif-row-meta">
                    {formatWhen(n.createdAt)}
                    {n.link ? ' · Open linked item' : ''}
                  </span>
                </button>
                <div className="notif-row-actions">
                  {!n.read && (
                    <button
                      type="button"
                      className="secondary btn-compact"
                      disabled={busyId === n._id}
                      onClick={() => markRead(n._id)}
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="adm-pagination">
        <button
          type="button"
          className="secondary btn-compact"
          disabled={pageSafe <= 1 || loading}
          onClick={() => setPage((p) => Math.max(1, p - 1))}
        >
          Previous
        </button>
        <span className="muted">
          Page {pageSafe} of {totalPages}
        </span>
        <button
          type="button"
          className="secondary btn-compact"
          disabled={pageSafe >= totalPages || loading}
          onClick={() => setPage((p) => p + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
