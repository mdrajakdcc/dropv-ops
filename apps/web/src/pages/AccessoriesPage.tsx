import { formatUsd } from '@dropv-ops/shared';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { CatalogThumb, ProductImageField, ProductImageList } from '../components/products/ProductImageField';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type AccessoryRow = {
  _id: string;
  id: number;
  name: string;
  slug: string;
  description?: string;
  price: number;
  stripePriceId?: string;
  discountPrice?: number;
  discountPriceId?: string;
  status: boolean;
  stock?: number;
  image?: string;
  bannerImage?: string;
  carouselImages?: string[];
  seo?: SeoForm;
};

type FormState = {
  name: string;
  slug: string;
  description: string;
  price: string;
  stripePriceId: string;
  discountPrice: string;
  discountPriceId: string;
  status: boolean;
  stock: string;
  bannerImage: string;
  carouselImages: string[];
  seo: SeoForm;
};

const PAGE_SIZE = 12;

const emptyForm: FormState = {
  name: '',
  slug: '',
  description: '',
  price: '',
  stripePriceId: '',
  discountPrice: '',
  discountPriceId: '',
  status: true,
  stock: '',
  bannerImage: '',
  carouselImages: [],
  seo: emptySeo,
};

function formatPrice(value: number) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  return formatUsd(value);
}

function num(value: string) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function formFromRow(row: AccessoryRow): FormState {
  return {
    name: row.name || '',
    slug: row.slug || '',
    description: row.description || '',
    price: row.price ? String(row.price) : '',
    stripePriceId: row.stripePriceId || '',
    discountPrice: row.discountPrice ? String(row.discountPrice) : '',
    discountPriceId: row.discountPriceId || '',
    status: row.status !== false,
    stock: row.stock != null ? String(row.stock) : '',
    bannerImage: row.bannerImage || row.image || '',
    carouselImages: row.carouselImages || [],
    seo: seoFromRow(row.seo),
  };
}

function payloadFromForm(form: FormState) {
  return {
    name: form.name.trim(),
    slug: form.slug.trim(),
    description: form.description.trim(),
    price: num(form.price),
    stripePriceId: form.stripePriceId.trim(),
    discountPrice: num(form.discountPrice),
    discountPriceId: form.discountPriceId.trim(),
    status: form.status,
    stock: num(form.stock),
    bannerImage: form.bannerImage.trim(),
    image: form.bannerImage.trim(),
    carouselImages: form.carouselImages.filter((url) => url.trim()),
    seo: seoPayload(form.seo),
  };
}

export function AccessoriesPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const canRead = isAdmin;
  const canCreate = isAdmin;
  const canUpdate = isAdmin;
  const canDelete = isAdmin;
  const canWrite = canCreate || canUpdate || canDelete;

  const [items, setItems] = useState<AccessoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<AccessoryRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: AccessoryRow[] }>('/accessories');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load accessories');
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
        row.name.toLowerCase().includes(q) ||
        (row.slug || '').toLowerCase().includes(q) ||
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
      { label: 'Accessories', value: String(items.length) },
      { label: 'On website', value: String(live) },
      { label: 'Hidden', value: String(items.length - live) },
    ];
  }, [items]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMode('create');
  }

  function openEdit(row: AccessoryRow) {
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
        await api(`/accessories/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('Accessory updated');
      } else {
        await api('/accessories', { method: 'POST', json: payload });
        toast.success('Accessory created');
      }
      setMode('closed');
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not save accessory');
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebsite(row: AccessoryRow) {
    setBusyId(row._id);
    try {
      await api(`/accessories/${row._id}`, {
        method: 'PATCH',
        json: { status: !row.status },
      });
      toast.success(row.status ? 'Hidden from website' : 'Now showing on website');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update accessory');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: AccessoryRow) {
    if (!window.confirm(`Delete “${row.name}”? It will disappear from the website.`)) return;
    setBusyId(row._id);
    try {
      await api(`/accessories/${row._id}`, { method: 'DELETE' });
      toast.success('Accessory deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete accessory');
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
          <h1 className="adm-title">Accessories</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canCreate && (
            <button type="button" onClick={openCreate}>
              New accessory
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>All accessories</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search accessories…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search accessories"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No accessories"
            body={canCreate ? 'Add an accessory to use it on products and the website.' : 'Nothing to show yet.'}
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Accessory</th>
                  <th>Slug</th>
                  <th>Price</th>
                  <th>Stock</th>
                  <th>Website</th>
                  {canWrite ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <div className="product-name-cell">
                        {row.bannerImage || row.image ? (
                          <CatalogThumb src={(row.bannerImage || row.image)!} />
                        ) : null}
                        <div>
                          <strong>{row.name}</strong>
                          <div className="muted">#{row.id}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code>{row.slug}</code>
                    </td>
                    <td>{formatPrice(row.price)}</td>
                    <td>{row.stock ?? 0}</td>
                    <td>
                      <span className={`adm-status ${row.status ? 'on' : 'off'}`}>
                        {row.status ? 'Published' : 'Hidden'}
                      </span>
                    </td>
                    {canWrite ? (
                      <td>
                        <div className="adm-row-actions">
                          {canUpdate && (
                            <button type="button" className="secondary btn-compact" onClick={() => openEdit(row)}>
                              Edit
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              className="secondary btn-compact"
                              disabled={busyId === row._id}
                              onClick={() => toggleWebsite(row)}
                            >
                              {row.status ? 'Hide' : 'Publish'}
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="danger btn-compact"
                              disabled={busyId === row._id}
                              onClick={() => remove(row)}
                            >
                              Delete
                            </button>
                          )}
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
        title={mode === 'edit' ? 'Edit accessory' : 'New accessory'}
        onClose={() => setMode('closed')}
        closeOnBackdrop={false}
        wide
      >
        <form className="stack product-form" onSubmit={save}>
          <section className="product-form-section">
            <h3>Basics</h3>
            <div className="adm-form-grid">
              <label className="field">
                <span>Name</span>
                <input
                  required
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Accessory name"
                />
              </label>
              <label className="field">
                <span>Slug</span>
                <input
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value })}
                  placeholder="accessory-slug"
                />
              </label>
              <label className="field">
                <span>Stock</span>
                <input
                  type="number"
                  min={0}
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  placeholder="0"
                />
              </label>
            </div>
            <label className="field">
              <span>Description</span>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Accessory description shown on the website"
              />
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                checked={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.checked })}
              />
              <span>Show on website</span>
            </label>
          </section>

          <section className="product-form-section">
            <h3>Pricing</h3>
            <div className="adm-form-grid">
              <label className="field">
                <span>Price</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  placeholder="0"
                />
              </label>
              <label className="field">
                <span>Stripe price ID</span>
                <input
                  value={form.stripePriceId}
                  onChange={(e) => setForm({ ...form, stripePriceId: e.target.value })}
                  placeholder="price_…"
                />
              </label>
              <label className="field">
                <span>Discount price</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.discountPrice}
                  onChange={(e) => setForm({ ...form, discountPrice: e.target.value })}
                  placeholder="0"
                />
              </label>
              <label className="field">
                <span>Discount Stripe ID</span>
                <input
                  value={form.discountPriceId}
                  onChange={(e) => setForm({ ...form, discountPriceId: e.target.value })}
                  placeholder="price_…"
                />
              </label>
            </div>
          </section>

          <section className="product-form-section">
            <h3>Images</h3>
            <ProductImageField
              label="Banner"
              value={form.bannerImage}
              onChange={(bannerImage) => setForm({ ...form, bannerImage })}
            />
            <ProductImageList
              label="Carousel"
              values={form.carouselImages}
              onChange={(carouselImages) => setForm({ ...form, carouselImages })}
            />
          </section>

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
