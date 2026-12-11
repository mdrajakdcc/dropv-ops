import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { TICKET_STATUSES } from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { toast } from '../components/Toast';

type TicketRow = {
  _id: string;
  title: string;
  description?: string;
  status: string;
  source: string;
  surveyScore?: number;
  jobId?: { _id: string; jobNumber: string; status: string } | null;
  customerId?: { _id: string; name: string; phone?: string } | null;
  assigneeId?: { _id: string; name: string; email?: string } | null;
  createdBy?: { _id: string; name: string; email?: string } | null;
};

type JobOption = { _id: string; jobNumber: string };
type PersonOption = { _id: string; name: string; email: string };

const STATUS_FILTERS = ['all', 'needs_response', ...TICKET_STATUSES] as const;
type StatusFilter = (typeof STATUS_FILTERS)[number];

function parseStatusFilter(value: string | null): StatusFilter {
  if (value && (STATUS_FILTERS as readonly string[]).includes(value)) {
    return value as StatusFilter;
  }
  return 'all';
}

function statusMatches(ticketStatus: string, filter: StatusFilter) {
  if (filter === 'all') return true;
  if (filter === 'needs_response') {
    return ticketStatus === 'open' || ticketStatus === 'in_progress';
  }
  return ticketStatus === filter;
}

export function TicketsPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState<TicketRow[]>([]);
  const [jobs, setJobs] = useState<JobOption[]>([]);
  const [people, setPeople] = useState<PersonOption[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', description: '', jobId: '', assigneeId: '' });
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() =>
    parseStatusFilter(searchParams.get('status'))
  );

  const canCreate = can(user, 'tickets:create', 'tickets:manage');
  const canUpdate = can(user, 'tickets:update', 'tickets:manage');

  useEffect(() => {
    setStatusFilter(parseStatusFilter(searchParams.get('status')));
  }, [searchParams]);

  async function load() {
    const res = await api<{ data: TicketRow[] }>('/tickets');
    setItems(res.data);
  }

  useEffect(() => {
    load().catch((e) => toast.error(e.message || 'Failed to load tickets'));
    if (canCreate) {
      api<{ data: JobOption[] }>('/jobs')
        .then((r) => setJobs(r.data.map((j: any) => ({ _id: j._id, jobNumber: j.jobNumber }))))
        .catch(() => undefined);
      api<{ data: PersonOption[] }>('/users/assignees')
        .then((r) => setPeople(r.data))
        .catch(() => undefined);
    }
  }, [canCreate]);

  const filtered = useMemo(
    () => items.filter((t) => statusMatches(t.status, statusFilter)),
    [items, statusFilter]
  );

  function setStatusFilterAndUrl(next: StatusFilter) {
    setStatusFilter(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'all') nextParams.delete('status');
    else nextParams.set('status', next);
    setSearchParams(nextParams, { replace: true });
  }

  async function updateStatus(id: string, status: string) {
    setBusyId(id);
    try {
      const res = await api<{ data: TicketRow }>(`/tickets/${id}`, {
        method: 'PATCH',
        json: { status },
      });
      setItems((prev) => prev.map((t) => (t._id === id ? res.data : t)));
      toast.success('Ticket status updated');
    } catch (e: any) {
      toast.error(e.message || 'Could not update ticket');
    } finally {
      setBusyId(null);
    }
  }

  async function createTicket(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/tickets', {
        method: 'POST',
        json: {
          title: form.title.trim(),
          description: form.description.trim(),
          jobId: form.jobId || null,
          assigneeId: form.assigneeId || null,
        },
      });
      setModalOpen(false);
      setForm({ title: '', description: '', jobId: '', assigneeId: '' });
      toast.success('Ticket created');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not create ticket');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 className="page-title">Tickets</h1>
          <p className="page-sub">Support follow-ups from surveys and manual reports.</p>
        </div>
        {canCreate && (
          <button type="button" onClick={() => setModalOpen(true)}>
            New ticket
          </button>
        )}
      </div>

      <div className="row" style={{ marginBottom: '0.75rem', gap: '0.75rem', alignItems: 'center' }}>
        <label className="field" style={{ margin: 0, minWidth: 220 }}>
          <span className="sr-only">Filter by status</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilterAndUrl(e.target.value as StatusFilter)}
            aria-label="Filter by status"
          >
            <option value="all">All statuses</option>
            <option value="needs_response">Needs response</option>
            {TICKET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        </label>
        <p className="muted" style={{ margin: 0 }}>
          <strong>{filtered.length}</strong> of {items.length} tickets
          {statusFilter === 'needs_response'
            ? ' · needs response'
            : statusFilter !== 'all'
              ? ` · ${statusFilter.replaceAll('_', ' ')}`
              : ''}
        </p>
      </div>

      <div className="card">
        <table className="table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Job</th>
              <th>Created by</th>
              <th>Assignee</th>
              <th>Status</th>
              <th>Source</th>
              <th>Score</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((t) => (
              <tr key={t._id}>
                <td>
                  <div>{t.title}</div>
                  {t.description ? <div className="muted">{t.description.slice(0, 80)}</div> : null}
                </td>
                <td>
                  {t.jobId?._id ? (
                    <Link to={`/jobs/${t.jobId._id}`}>{t.jobId.jobNumber}</Link>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                <td>{t.createdBy?.name || <span className="muted">—</span>}</td>
                <td>{t.assigneeId?.name || <span className="muted">—</span>}</td>
                <td>
                  {canUpdate ? (
                    <select
                      aria-label={`Status for ${t.title}`}
                      value={t.status}
                      disabled={busyId === t._id}
                      onChange={(e) => updateStatus(t._id, e.target.value)}
                    >
                      {TICKET_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s.replaceAll('_', ' ')}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="badge">{t.status}</span>
                  )}
                </td>
                <td>{t.source.replaceAll('_', ' ')}</td>
                <td>{t.surveyScore ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <p className="muted">
            {items.length ? 'No tickets match this filter.' : 'No tickets yet.'}
          </p>
        )}
      </div>

      <AdminModal
        open={modalOpen}
        title="New ticket"
        description="Create a ticket and optionally assign a person."
        onClose={() => setModalOpen(false)}
      >
        <form className="stack" onSubmit={createTicket}>
          <label className="field">
            <span>Title</span>
            <input
              required
              autoFocus
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="Issue summary"
            />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Details…"
            />
          </label>
          <label className="field">
            <span>Job (optional)</span>
            <select
              value={form.jobId}
              onChange={(e) => setForm({ ...form, jobId: e.target.value })}
              aria-label="Related job"
            >
              <option value="">None</option>
              {jobs.map((j) => (
                <option key={j._id} value={j._id}>
                  {j.jobNumber}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Person (optional)</span>
            <select
              value={form.assigneeId}
              onChange={(e) => setForm({ ...form, assigneeId: e.target.value })}
              aria-label="Assignee"
            >
              <option value="">Unassigned</option>
              {people.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
