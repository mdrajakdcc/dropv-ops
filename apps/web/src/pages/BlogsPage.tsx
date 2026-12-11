import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { LegalEditor } from '../components/LegalEditor';
import { CatalogThumb, ProductImageField } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type BlogRow = {
  _id: string;
  id: number;
  title: string;
  slug: string;
  excerpt?: string;
  content?: string;
  image?: string;
  publishedAt?: string | null;
  status: boolean;
  seo?: SeoForm;
};

type FormState = {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  image: string;
  publishedAt: string;
  status: boolean;
  seo: SeoForm;
};

const PAGE_SIZE = 12;

const emptyForm: FormState = {
  title: '',
  slug: '',
  excerpt: '',
  content: '',
  image: '',
  publishedAt: '',
  status: true,
  seo: emptySeo,
};

function toDateInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString();
}

function formFromRow(row: BlogRow): FormState {
  return {
    title: row.title || '',
    slug: row.slug || '',
    excerpt: row.excerpt || '',
    content: row.content || '',
    image: row.image || '',
    publishedAt: toDateInput(row.publishedAt),
    status: row.status !== false,
    seo: seoFromRow(row.seo),
  };
}

function payloadFromForm(form: FormState) {
  return {
    title: form.title.trim(),
    slug: form.slug.trim(),
    excerpt: form.excerpt.trim(),
    content: form.content,
    image: form.image.trim(),
    publishedAt: form.publishedAt || null,
    status: form.status,
    seo: seoPayload(form.seo),
  };
}

export function BlogsPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const canRead = isAdmin;
  const canWrite = isAdmin;

  const [items, setItems] = useState<BlogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<BlogRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: BlogRow[] }>('/blogs');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load blogs');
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
        (row.excerpt || '').toLowerCase().includes(q)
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
      { label: 'Blogs', value: String(items.length) },
      { label: 'On website', value: String(live) },
      { label: 'Hidden', value: String(items.length - live) },
    ];
  }, [items]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMode('create');
  }

  function openEdit(row: BlogRow) {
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
        await api(`/blogs/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('Blog updated');
      } else {
        await api('/blogs', { method: 'POST', json: payload });
        toast.success('Blog created');
      }
      setMode('closed');
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not save blog');
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebsite(row: BlogRow) {
    setBusyId(row._id);
    try {
      await api(`/blogs/${row._id}`, {
        method: 'PATCH',
        json: { status: !row.status },
      });
      toast.success(row.status ? 'Hidden from website' : 'Now showing on website');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update blog');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: BlogRow) {
    if (!window.confirm(`Delete “${row.title}”? It will disappear from the website.`)) return;
    setBusyId(row._id);
    try {
      await api(`/blogs/${row._id}`, { method: 'DELETE' });
      toast.success('Blog deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete blog');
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
          <h1 className="adm-title">Blogs</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canWrite && (
            <button type="button" onClick={openCreate}>
              New blog
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>All blogs</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search blogs…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search blogs"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No blogs"
            body={canWrite ? 'Add a blog post to show it on the website.' : 'Nothing to show yet.'}
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Post</th>
                  <th>Slug</th>
                  <th>Published</th>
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
                    <td>
                      <code>{row.slug}</code>
                    </td>
                    <td>{formatDate(row.publishedAt)}</td>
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
        title={mode === 'edit' ? 'Edit blog' : 'New blog'}
        onClose={() => setMode('closed')}
        size="xl"
      >
        <form className="stack product-form" onSubmit={save}>
          <div className="adm-form-grid">
            <label className="field">
              <span>Title</span>
              <input
                required
                autoFocus
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Blog title"
              />
            </label>
            <label className="field">
              <span>Slug</span>
              <input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="blog-slug"
              />
            </label>
            <label className="field">
              <span>Published date</span>
              <input
                type="date"
                value={form.publishedAt}
                onChange={(e) => setForm({ ...form, publishedAt: e.target.value })}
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
          <ProductImageField label="Cover image" value={form.image} onChange={(image) => setForm({ ...form, image })} />
          <label className="field">
            <span>Excerpt</span>
            <textarea
              rows={3}
              value={form.excerpt}
              onChange={(e) => setForm({ ...form, excerpt: e.target.value })}
              placeholder="Short summary shown on the blog list"
            />
          </label>
          <div className="field">
            <span>Content</span>
            <LegalEditor
              editorId={editing?._id || 'new-blog'}
              value={form.content}
              onChange={(content) => setForm((prev) => ({ ...prev, content }))}
              disabled={saving}
            />
          </div>
          <SeoFields value={form.seo} onChange={(seo) => setForm((prev) => ({ ...prev, seo }))} />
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
