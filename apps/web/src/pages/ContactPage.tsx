import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type ContactRow = {
  address?: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  mapUrl?: string;
  website?: string;
  status?: boolean;
  seo?: SeoForm;
};

type FormState = {
  address: string;
  phone: string;
  email: string;
  whatsapp: string;
  mapUrl: string;
  website: string;
  status: boolean;
  seo: SeoForm;
};

const emptyForm: FormState = {
  address: '',
  phone: '',
  email: '',
  whatsapp: '',
  mapUrl: '',
  website: '',
  status: true,
  seo: emptySeo,
};

export function ContactPage() {
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ data: ContactRow }>('/contact');
      const row = res.data || {};
      setForm({
        address: row.address || '',
        phone: row.phone || '',
        email: row.email || '',
        whatsapp: row.whatsapp || '',
        mapUrl: row.mapUrl || '',
        website: row.website || '',
        status: row.status !== false,
        seo: seoFromRow(row.seo),
      });
    } catch (err: any) {
      toast.error(err.message || 'Could not load contact information');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await api('/contact', {
        method: 'PATCH',
        json: {
          address: form.address.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          whatsapp: form.whatsapp.trim(),
          mapUrl: form.mapUrl.trim(),
          website: form.website.trim(),
          status: form.status,
          seo: seoPayload(form.seo),
        },
      });
      toast.success('Contact information saved');
    } catch (err: any) {
      toast.error(err.message || 'Could not save contact information');
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website</p>
          <h1 className="adm-title">Contact Information</h1>
        </div>
        <div className="adm-header-actions">
          <button type="button" className="secondary btn-compact" onClick={() => load()} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <section className="adm-card">
        {loading ? (
          <p className="muted">Loading…</p>
        ) : (
          <form className="stack product-form" onSubmit={save}>
            <label className="field-check">
              <input
                type="checkbox"
                checked={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.checked })}
              />
              <span>Show on website</span>
            </label>
            <label className="field">
              <span>Address</span>
              <textarea
                rows={3}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Office address"
              />
            </label>
            <div className="adm-form-grid">
              <label className="field">
                <span>Phone</span>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="(555) 123-4567"
                />
              </label>
              <label className="field">
                <span>WhatsApp</span>
                <input
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                  placeholder="(555) 123-4567"
                />
              </label>
              <label className="field">
                <span>Email</span>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="info@example.com"
                />
              </label>
              <label className="field">
                <span>Website</span>
                <input
                  value={form.website}
                  onChange={(e) => setForm({ ...form, website: e.target.value })}
                  placeholder="www.dubdev.ae"
                />
              </label>
              <label className="field">
                <span>Map link</span>
                <input
                  value={form.mapUrl}
                  onChange={(e) => setForm({ ...form, mapUrl: e.target.value })}
                  placeholder="https://maps.google.com/…"
                />
              </label>
            </div>
            <SeoFields value={form.seo} onChange={(seo) => setForm({ ...form, seo })} />
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
