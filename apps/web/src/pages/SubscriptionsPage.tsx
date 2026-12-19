import { formatUsd } from '@dropv-ops/shared';
import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { AdminModal } from '../components/admin/AdminModal';
import { AdminStatCards } from '../components/admin/AdminStatCards';
import { EmptyState, SkeletonRows } from '../components/admin/EmptyState';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type SubscriptionRow = {
  _id: string;
  id: number;
  name: string;
  slug: string;
  monthlyPrice?: number;
  yearlyPrice?: number;
  popular?: boolean;
  badge?: string;
  priceLabel?: string;
  includesPlan?: string;
  featuresHeading?: string;
  features?: string[];
  status: boolean;
  seo?: SeoForm;
};

type FormState = {
  name: string;
  monthlyPrice: string;
  yearlyPrice: string;
  popular: boolean;
  badge: string;
  priceLabel: string;
  includesPlan: string;
  featuresHeading: string;
  features: string[];
  status: boolean;
  seo: SeoForm;
};

const PAGE_SIZE = 12;

const emptyForm: FormState = {
  name: '',
  monthlyPrice: '',
  yearlyPrice: '',
  popular: false,
  badge: '',
  priceLabel: '',
  includesPlan: '',
  featuresHeading: '',
  features: [],
  status: true,
  seo: emptySeo,
};

function formatPrice(value: number, priceLabel?: string) {
  if (!Number.isFinite(value) || value <= 0) return priceLabel?.trim() || 'Included';
  return formatUsd(value);
}

function num(value: string) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function lastFilled(values: string[]) {
  if (!values.length) return true;
  return Boolean(values[values.length - 1].trim());
}

function formFromRow(row: SubscriptionRow): FormState {
  const features = row.features || [];
  return {
    name: row.name || '',
    monthlyPrice: row.monthlyPrice ? String(row.monthlyPrice) : '',
    yearlyPrice: row.yearlyPrice ? String(row.yearlyPrice) : '',
    popular: Boolean(row.popular),
    badge: row.badge || '',
    priceLabel: row.priceLabel || '',
    includesPlan: row.includesPlan || '',
    featuresHeading: row.featuresHeading || '',
    features,
    status: row.status !== false,
    seo: seoFromRow(row.seo),
  };
}

function payloadFromForm(form: FormState) {
  const features = form.features.map((row) => row.trim()).filter(Boolean);
  return {
    name: form.name.trim(),
    monthlyPrice: num(form.monthlyPrice),
    yearlyPrice: num(form.yearlyPrice),
    popular: form.popular,
    badge: form.badge.trim(),
    priceLabel: form.priceLabel.trim(),
    includesPlan: form.includesPlan.trim(),
    featuresHeading: form.featuresHeading.trim(),
    features,
    status: form.status,
    seo: seoPayload(form.seo),
  };
}

export function SubscriptionsPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const canRead = isAdmin;
  const canWrite = isAdmin;

  const [items, setItems] = useState<SubscriptionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editing, setEditing] = useState<SubscriptionRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: SubscriptionRow[] }>('/subscriptions');
      setItems(Array.isArray(res.data) ? res.data : []);
    } catch (err: any) {
      toast.error(err.message || 'Could not load subscriptions');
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
        (row.featuresHeading || '').toLowerCase().includes(q) ||
        (row.features || []).some((feature) => feature.toLowerCase().includes(q))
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
      { label: 'Plans', value: String(items.length) },
      { label: 'On website', value: String(live) },
      { label: 'Most popular', value: String(items.filter((item) => item.popular).length) },
    ];
  }, [items]);

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setMode('create');
  }

  function openEdit(row: SubscriptionRow) {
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
        await api(`/subscriptions/${editing._id}`, { method: 'PATCH', json: payload });
        toast.success('Subscription updated');
      } else {
        await api('/subscriptions', { method: 'POST', json: payload });
        toast.success('Subscription created');
      }
      setMode('closed');
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not save subscription');
    } finally {
      setSaving(false);
    }
  }

  async function toggleWebsite(row: SubscriptionRow) {
    setBusyId(row._id);
    try {
      await api(`/subscriptions/${row._id}`, {
        method: 'PATCH',
        json: { status: !row.status },
      });
      toast.success(row.status ? 'Hidden from website' : 'Now showing on website');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not update subscription');
    } finally {
      setBusyId(null);
    }
  }

  async function remove(row: SubscriptionRow) {
    if (!window.confirm(`Delete “${row.name}”? It will disappear from the website.`)) return;
    setBusyId(row._id);
    try {
      await api(`/subscriptions/${row._id}`, { method: 'DELETE' });
      toast.success('Subscription deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete subscription');
    } finally {
      setBusyId(null);
    }
  }

  function addFeature() {
    if (!lastFilled(form.features)) {
      toast.error('Fill the current row before adding another');
      return;
    }
    setForm((prev) => ({ ...prev, features: [...prev.features, ''] }));
  }

  if (!canRead) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website catalog</p>
          <h1 className="adm-title">Subscriptions</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {canWrite && (
            <button type="button" onClick={openCreate}>
              New subscription
            </button>
          )}
        </div>
      </header>

      <AdminStatCards stats={stats} />

      <section className="adm-card">
        <div className="adm-card-head">
          <div>
            <h2>All subscriptions</h2>
            <p>{filtered.length} shown</p>
          </div>
          <div className="adm-toolbar">
            <input
              className="adm-search"
              placeholder="Search subscriptions…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search subscriptions"
            />
          </div>
        </div>

        {loading ? (
          <SkeletonRows rows={8} cols={5} />
        ) : rows.length === 0 ? (
          <EmptyState
            title="No subscriptions"
            body={canWrite ? 'Add a subscription plan to show it on the website.' : 'Nothing to show yet.'}
          />
        ) : (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Monthly</th>
                  <th>Yearly</th>
                  <th>Features</th>
                  <th>Website</th>
                  {canWrite ? <th>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id}>
                    <td>
                      <strong>{row.name}</strong>
                      <div className="muted">
                        #{row.id}
                        {row.popular ? ` · ${row.badge || 'Most popular'}` : row.badge ? ` · ${row.badge}` : ''}
                        {row.includesPlan
                          ? ` · Builds on ${items.find((p) => p.slug === row.includesPlan)?.name || row.includesPlan}`
                          : ''}
                      </div>
                    </td>
                    <td>{formatPrice(row.monthlyPrice || 0, row.priceLabel)}</td>
                    <td>{formatPrice(row.yearlyPrice || 0, row.priceLabel)}</td>
                    <td>{row.features?.length || 0}</td>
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
        title={mode === 'edit' ? 'Edit subscription' : 'New subscription'}
        onClose={() => setMode('closed')}
        wide
      >
        <form className="stack product-form" onSubmit={save}>
          <label className="field">
            <span>Subscription name</span>
            <input
              required
              autoFocus
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="dropV Basic"
            />
          </label>
          <div className="adm-form-grid">
            <label className="field">
              <span>Monthly price</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.monthlyPrice}
                onChange={(e) => setForm({ ...form, monthlyPrice: e.target.value })}
                placeholder="0 for Included"
              />
            </label>
            <label className="field">
              <span>Yearly price</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.yearlyPrice}
                onChange={(e) => setForm({ ...form, yearlyPrice: e.target.value })}
                placeholder="0 for Included"
              />
            </label>
          </div>
          <label className="field">
            <span>Price label</span>
            <input
              value={form.priceLabel}
              onChange={(e) => setForm({ ...form, priceLabel: e.target.value })}
              placeholder="Price coming soon"
            />
          </label>
          <p className="muted">
            The price label is shown while both prices are 0. Leave both prices at 0 and the label empty to show
            “Included”, like Basic.
          </p>
          <div className="product-form-checks">
            <label className="field-check">
              <input
                type="checkbox"
                checked={form.popular}
                onChange={(e) => setForm({ ...form, popular: e.target.checked })}
              />
              <span>Most popular</span>
            </label>
            <label className="field-check">
              <input
                type="checkbox"
                checked={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.checked })}
              />
              <span>Show on website</span>
            </label>
          </div>
          <div className="adm-form-grid">
            <label className="field">
              <span>Badge</span>
              <input
                value={form.badge}
                onChange={(e) => setForm({ ...form, badge: e.target.value })}
                placeholder="Most Popular"
              />
            </label>
            <label className="field">
              <span>Builds on plan</span>
              <select value={form.includesPlan} onChange={(e) => setForm({ ...form, includesPlan: e.target.value })}>
                <option value="">None</option>
                {items
                  .filter((p) => p._id !== editing?._id)
                  .map((p) => (
                    <option key={p._id} value={p.slug}>
                      {p.name}
                    </option>
                  ))}
                {form.includesPlan && !items.some((p) => p.slug === form.includesPlan) ? (
                  <option value={form.includesPlan}>{form.includesPlan} (not found)</option>
                ) : null}
              </select>
            </label>
          </div>
          <p className="muted">
            With a plan chosen, the website shows “Everything in &lt;plan&gt;, and” above the features, instead of the
            features heading.
          </p>
          <label className="field">
            <span>Features heading</span>
            <input
              value={form.featuresHeading}
              onChange={(e) => setForm({ ...form, featuresHeading: e.target.value })}
              placeholder="Key Features"
            />
          </label>
          <section className="product-form-section">
            <div className="product-form-section-head">
              <h3>Features</h3>
              <button type="button" className="secondary btn-compact" onClick={addFeature}>
                Add feature
              </button>
            </div>
            {form.features.length === 0 ? (
              <p className="muted">None yet.</p>
            ) : (
              form.features.map((feature, index) => (
                <div key={`feature-${index}`} className="product-repeat-row product-repeat-row-single">
                  <input
                    placeholder="Feature"
                    value={feature}
                    onChange={(e) => {
                      const next = [...form.features];
                      next[index] = e.target.value;
                      setForm({ ...form, features: next });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({
                        ...form,
                        features: form.features.filter((_, i) => i !== index),
                      })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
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
