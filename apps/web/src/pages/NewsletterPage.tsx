import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';

type SubscriberRow = {
  _id: string;
  email: string;
  sources?: string[];
  productSlugs?: string[];
  planSlugs?: string[];
  createdAt?: string;
  updatedAt?: string;
};

const SOURCE_LABELS: Record<string, string> = {
  footer: 'Footer',
  contact: 'Contact page',
  notify_me: 'Notify me',
  products: 'Products',
  subscriptions: 'Subscriptions',
  other: 'Other',
};

function sourceLabel(source: string) {
  return SOURCE_LABELS[source] || source;
}

const PAGE_SIZE = 12;

function formatWhen(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept', 'Oct', 'Nov', 'Dec'];
  const day = date.getDate();
  const month = months[date.getMonth()];
  const year = date.getFullYear();
  const minutes = String(date.getMinutes()).padStart(2, '0');
  let hours = date.getHours();
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${day} ${month} ${year}, ${hours}:${minutes} ${ampm}`;
}

function isSameDay(value?: string) {
  if (!value) return false;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return false;
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

export function NewsletterPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const [items, setItems] = useState<SubscriberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [source, setSource] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = source ? `?source=${encodeURIComponent(source)}` : '';
      const res = await api<{ data: SubscriberRow[] }>(`/website/newsletter${qs}`);
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load newsletter subscribers');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [source]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (row) =>
        row.email.toLowerCase().includes(q) ||
        (row.productSlugs || []).some((slug) => slug.toLowerCase().includes(q)) ||
        (row.planSlugs || []).some((slug) => slug.toLowerCase().includes(q))
    );
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [query, source]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const stats = useMemo(
    () => [
      { label: source ? `Subscribers · ${sourceLabel(source)}` : 'Subscribers', value: String(items.length) },
      {
        label: 'Waiting for launch',
        value: String(items.filter((row) => (row.sources || []).includes('notify_me')).length),
      },
      { label: 'Today', value: String(items.filter((row) => isSameDay(row.createdAt)).length) },
    ],
    [items, source]
  );

  if (!isAdmin) {
    return <ForbiddenPage message="Only administrators can view newsletter subscribers." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website</p>
          <h1 className="adm-title">Newsletter</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>Subscribers</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search email or product…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search newsletter emails"
            />
            <select value={source} onChange={(e) => setSource(e.target.value)} aria-label="Filter by signup source">
              <option value="">All sources</option>
              {Object.entries(SOURCE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={4} />
        ) : rows.length === 0 ? (
          <EmptyState title="No subscribers" body="Emails from the website newsletter form will appear here." />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Signed up from</th>
                  <th>Interested in</th>
                  <th>Subscribed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <strong>{row.email}</strong>
                    </td>
                    <td>
                      {(row.sources || []).length ? (
                        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                          {(row.sources || []).map((s) => (
                            <span key={s} className={`adm-status ${s === 'notify_me' ? 'on' : ''}`}>
                              {sourceLabel(s)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      {[...(row.productSlugs || []), ...(row.planSlugs || []).map((slug) => `${slug} plan`)].join(', ') || (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <span className="muted">{formatWhen(row.createdAt)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pageCount > 1 ? (
          <div className="adm-pagination">
            <button type="button" className="secondary btn-compact" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </button>
            <span className="muted">
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              className="secondary btn-compact"
              disabled={page >= pageCount}
              onClick={() => setPage(page + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
