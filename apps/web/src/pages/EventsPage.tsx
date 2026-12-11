import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { CatalogThumb, ProductImageField } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type EventRow = {
  _id: string;
  id: number;
  title: string;
  slug: string;
  dateLabel?: string;
  description?: string;
  image?: string;
  videoUrl?: string;
  sort?: number;
  status: boolean;
  seo?: SeoForm;
};

type FormState = {
  title: string;
  slug: string;
  dateLabel: string;
  description: string;
  image: string;
  videoUrl: string;
  sort: string;
  status: boolean;
  seo: SeoForm;
};

const PAGE_SIZE = 12;

const emptyForm: FormState = {
  title: '',
  slug: '',
  dateLabel: '',
  description: '',
  image: '',
  videoUrl: '',
  sort: '',
  status: true,
  seo: emptySeo,
};

function formFromRow(row: EventRow): FormState {
  return {
    title: row.title || '',
    slug: row.slug || '',
    dateLabel: row.dateLabel || '',
    description: row.description || '',
    image: row.image || '',
    videoUrl: row.videoUrl || '',
    sort: row.sort != null ? String(row.sort) : '',
    status: row.status !== false,
    seo: seoFromRow(row.seo),
  };
}

function payloadFromForm(form: FormState) {
  const sort = Number(form.sort);
  return {
    title: form.title.trim(),
    slug: form.slug.trim(),
    dateLabel: form.dateLabel.trim(),
    description: form.description.trim(),
    image: form.image.trim(),
    videoUrl: form.videoUrl.trim(),
    sort: Number.isFinite(sort) ? sort : 0,
    status: form.status,
    seo: seoPayload(form.seo),
  };
}

export function EventsPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const canRead = isAdmin;
  const canWrite = isAdmin;

  const [items, setItems] = useState<EventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<EventRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: EventRow[] }>('/events');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load events');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (canRead) load();
  }, [canRead, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (row) =>
        row.title.toLowerCase().includes(q) ||
        (row.slug || '').toLowerCase().includes(q) ||
        (row.dateLabel || '').toLowerCase().includes(q) ||
        (row.description || '').toLowerCase().includes(q)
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
    const live = items.filter((item) => item.status).length;
    return [
      { label: 'Events', value: String(items.length) },
      { label: 'On website', value: String(live) },
      { label: 'Hidden', value: String(items.length - live) },
    ];
  }, [items]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMode('create');
  }

  function openEdit(row: EventRow) {
    setEditing(row);
    setForm(formFromRow(row));
    setMode('edit');
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = payloadFromForm(form);
      if (mode === 'edit' && editing) {
        await api(`/events/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('Event updated');
      } else {
        await api('/events', { method: 'POST', json: payload });
        toast.success('Event created');
      }
      setMode('closed');
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not save event');
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebsite(row: EventRow) {
    setBusyId(row._id);
    try {
      await api(`/events/${row._id}`, {
        method: 'PATCH',
        json: { status: !row.status },
      });
      toast.success(row.status ? 'Hidden from website' : 'Now showing on website');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update event');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: EventRow) {
    if (!window.confirm(`Delete “${row.title}”? It will disappear from the website.`)) return;
    setBusyId(row._id);
    try {
      await api(`/events/${row._id}`, { method: 'DELETE' });
      toast.success('Event deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete event');
    } finally {
      setBusyId(null);
    }
  }

  if (!canRead) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website catalog</p>
          <h1 className="adm-title">Events</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canWrite && (
            <button type="button" onClick={openCreate}>
              New event
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>All events</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search events…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search events"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No events"
            body={canWrite ? 'Add an exhibition or event to show it on the homepage.' : 'Nothing to show yet.'}
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Date</th>
                  <th>Website</th>
                  {canWrite ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <div className="product-name-cell">
                        {row.image ? <CatalogThumb src={row.image} /> : null}
                        <div>
                          <strong>{row.title}</strong>
                          <div className="muted">#{row.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>{row.dateLabel || '—'}</td>
                    <td>
                      <span className={`adm-status ${row.status ? 'on' : 'off'}`}>
                        {row.status ? 'Published' : 'Hidden'}
                      </span>
                    </td>
                    {canWrite ? (
                      <td>
                        <div className="adm-row-actions">
                          <button type="button" className="secondary btn-compact" onClick={() => openEdit(row)}>
                            Edit
                          </button>
                          <button
                            type="button"
                            className="secondary btn-compact"
                            disabled={busyId === row._id}
                            onClick={() => toggleWebsite(row)}
                          >
                            {row.status ? 'Hide' : 'Publish'}
                          </button>
                          <button
                            type="button"
                            className="danger btn-compact"
                            disabled={busyId === row._id}
                            onClick={() => remove(row)}
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pageCount > 1 ? (
          <div className="adm-pagination">
            <button
              type="button"
              className="secondary btn-compact"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
            >
              Previous
            </button>
            <span>
              Page {page} / {pageCount}
            </span>
            <button
              type="button"
              className="secondary btn-compact"
              disabled={page >= pageCount}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        ) : null}
      </section>

      <AdminModal
        open={mode !== 'closed'}
        title={mode === 'edit' ? 'Edit event' : 'New event'}
        onClose={() => setMode('closed')}
        wide
      >
        <form className="stack product-form" onSubmit={save}>
          <label className="field">
            <span>Title</span>
            <input
              required
              autoFocus
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="CES Las Vegas"
            />
          </label>
          <div className="adm-form-grid">
            <label className="field">
              <span>Date label</span>
              <input
                value={form.dateLabel}
                onChange={(e) => setForm({ ...form, dateLabel: e.target.value })}
                placeholder="October 14–18, 2024"
              />
            </label>
            <label className="field">
              <span>Slug</span>
              <input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="ces-las-vegas"
              />
            </label>
            <label className="field">
              <span>Order</span>
              <input
                type="number"
                min={0}
                value={form.sort}
                onChange={(e) => setForm({ ...form, sort: e.target.value })}
                placeholder="1"
              />
            </label>
          </div>
          <label className="field-check">
            <input
              type="checkbox"
              checked={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.checked })}
            />
            <span>Show on website</span>
          </label>
          <ProductImageField label="Image" value={form.image} onChange={(image) => setForm({ ...form, image })} />
          <label className="field">
            <span>Video URL</span>
            <input
              value={form.videoUrl}
              onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
              placeholder="https://…"
            />
          </label>
          <label className="field">
            <span>Description</span>
            <textarea
              rows={4}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Event details shown on the homepage"
            />
          </label>
          <SeoFields value={form.seo} onChange={(seo) => setForm({ ...form, seo })} />
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="secondary" onClick={() => setMode('closed')}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : mode === 'edit' ? 'Save' : 'Create'}
            </button>
          </div>
        </form>
      </AdminModal>
    </div>
  );
}
