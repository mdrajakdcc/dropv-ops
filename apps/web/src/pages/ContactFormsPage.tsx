import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { Avatar } from '../components/admin/Avatar';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { stageLabel } from '../components/leads/types';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';

type LeadRef = {
  _id: string;
  name?: string;
  stage?: string;
  source?: string;
};

type FormRow = {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  subject?: string;
  productSlug?: string;
  message: string;
  createdAt?: string;
  leadId?: LeadRef | string | null;
};

const PAGE_SIZE = 12;

function leadOf(row: FormRow): LeadRef | null {
  if (!row.leadId) return null;
  if (typeof row.leadId === 'string') return { _id: row.leadId };
  return row.leadId._id ? row.leadId : null;
}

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

export function ContactFormsPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const [items, setItems] = useState<FormRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<FormRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: FormRow[] }>('/contact/forms');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load contact forms');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q) ||
        (row.phone || '').toLowerCase().includes(q) ||
        (row.subject || '').toLowerCase().includes(q) ||
        (row.productSlug || '').toLowerCase().includes(q) ||
        (row.message || '').toLowerCase().includes(q)
    );
  }, [items, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  useEffect(() => {
    setPage(1);
  }, [query]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const stats = useMemo(() => {
    const withLead = items.filter((row) => Boolean(leadOf(row))).length;
    return [
      { label: 'Submissions', value: String(items.length) },
      { label: 'Leads created', value: String(withLead) },
      { label: 'Today', value: String(items.filter((row) => isSameDay(row.createdAt)).length) },
    ];
  }, [items]);

  if (!isAdmin) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  const viewingLead = viewing ? leadOf(viewing) : null;

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website</p>
          <h1 className="adm-title">Contact Messages</h1>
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
            <h2>Submissions</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search name, email, phone, subject, product or message…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search contact forms"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={7} />
        ) : rows.length === 0 ? (
          <EmptyState title="No submissions" body="Website contact form messages will appear here." />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Phone</th>
                  <th>Subject</th>
                  <th>Product</th>
                  <th>Message</th>
                  <th>Submitted</th>
                  <th>Lead</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const lead = leadOf(row);
                  return (
                    <tr key={row._id}>
                      <td>
                        <div className="adm-user-cell">
                          <Avatar name={row.name} />
                          <div className="adm-user-cell-meta">
                            <strong>{row.name}</strong>
                            <span>{row.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>{row.phone || <span className="muted">—</span>}</td>
                      <td>{row.subject || <span className="muted">—</span>}</td>
                      <td>{row.productSlug || <span className="muted">—</span>}</td>
                      <td className="leads-notes-cell">
                        <span className="leads-notes-text" title={row.message}>
                          {row.message}
                        </span>
                      </td>
                      <td>
                        <span className="muted">{formatWhen(row.createdAt)}</span>
                      </td>
                      <td>
                        {lead ? (
                          <span className="adm-status on">{stageLabel(lead.stage || 'new')}</span>
                        ) : (
                          <span className="muted">No lead</span>
                        )}
                      </td>
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="secondary btn-compact" onClick={() => setViewing(row)}>
                            View
                          </button>
                          {lead ? (
                            <Link to={`/leads/${lead._id}`} className="secondary btn-compact">
                              Open lead
                            </Link>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      <AdminModal
        open={Boolean(viewing)}
        title={viewing?.name || 'Contact form'}
        description={[viewing?.email, viewing?.phone].filter(Boolean).join(' · ')}
        onClose={() => setViewing(null)}
      >
        {viewing ? (
          <div className="stack">
            <p className="muted">
              {[viewing.email, viewing.phone].filter(Boolean).join(' · ')}
              {viewing.createdAt ? ` · ${formatWhen(viewing.createdAt)}` : ''}
            </p>
            <p className="muted" style={{ margin: 0 }}>
              Phone: {viewing.phone || '—'} · Subject: {viewing.subject || '—'} · Product:{' '}
              {viewing.productSlug || '—'}
            </p>
            <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{viewing.message}</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              {viewingLead ? (
                <Link to={`/leads/${viewingLead._id}`} className="secondary btn-compact">
                  Open lead
                </Link>
              ) : null}
              <button type="button" className="secondary btn-compact" onClick={() => setViewing(null)}>
                Close
              </button>
            </div>
          </div>
        ) : null}
      </AdminModal>
    </div>
  );
}
