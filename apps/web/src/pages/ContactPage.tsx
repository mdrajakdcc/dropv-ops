import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type SocialLink = { platform: string; url: string };
type BusinessHour = { label: string; hours: string };

type ContactRow = {
  address?: string;
  phone?: string;
  email?: string;
  whatsapp?: string;
  mapUrl?: string;
  website?: string;
  title?: string;
  intro?: string;
  formTitle?: string;
  newsletterTitle?: string;
  newsletterBody?: string;
  socialLinks?: SocialLink[];
  businessHours?: BusinessHour[];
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
  title: string;
  intro: string;
  formTitle: string;
  newsletterTitle: string;
  newsletterBody: string;
  socialLinks: SocialLink[];
  businessHours: BusinessHour[];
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
  title: '',
  intro: '',
  formTitle: '',
  newsletterTitle: '',
  newsletterBody: '',
  socialLinks: [],
  businessHours: [],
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
        title: row.title || '',
        intro: row.intro || '',
        formTitle: row.formTitle || '',
        newsletterTitle: row.newsletterTitle || '',
        newsletterBody: row.newsletterBody || '',
        socialLinks: (row.socialLinks || []).map((r) => ({ platform: r?.platform || '', url: r?.url || '' })),
        businessHours: (row.businessHours || []).map((r) => ({ label: r?.label || '', hours: r?.hours || '' })),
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
    const socialLinks = form.socialLinks
      .map((r) => ({ platform: r.platform.trim(), url: r.url.trim() }))
      .filter((r) => r.platform || r.url);
    if (socialLinks.some((r) => !r.platform || !/^https?:\/\//i.test(r.url))) {
      toast.error('Each social link needs a platform and a full URL starting with https://');
      return;
    }
    const businessHours = form.businessHours
      .map((r) => ({ label: r.label.trim(), hours: r.hours.trim() }))
      .filter((r) => r.label || r.hours);
    if (businessHours.some((r) => !r.label)) {
      toast.error('Each business-hours row needs a day or label');
      return;
    }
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
          title: form.title.trim(),
          intro: form.intro.trim(),
          formTitle: form.formTitle.trim(),
          newsletterTitle: form.newsletterTitle.trim(),
          newsletterBody: form.newsletterBody.trim(),
          socialLinks,
          businessHours,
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
          <h1 className="adm-title">Contact Us</h1>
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

            <section className="product-form-section">
              <h3>Page text</h3>
              <label className="field">
                <span>Heading</span>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Get In Touch With Us"
                />
              </label>
              <label className="field">
                <span>Intro</span>
                <textarea
                  rows={3}
                  value={form.intro}
                  onChange={(e) => setForm({ ...form, intro: e.target.value })}
                  placeholder="Whether you have a question, need support, or just want to say hello…"
                />
              </label>
              <label className="field">
                <span>Form heading</span>
                <input
                  value={form.formTitle}
                  onChange={(e) => setForm({ ...form, formTitle: e.target.value })}
                  placeholder="Send Us a Message"
                />
              </label>
              <div className="adm-form-grid">
                <label className="field">
                  <span>Newsletter heading</span>
                  <input
                    value={form.newsletterTitle}
                    onChange={(e) => setForm({ ...form, newsletterTitle: e.target.value })}
                    placeholder="Stay Connected with DropV"
                  />
                </label>
                <label className="field">
                  <span>Newsletter text</span>
                  <input
                    value={form.newsletterBody}
                    onChange={(e) => setForm({ ...form, newsletterBody: e.target.value })}
                    placeholder="Subscribe for latest updates, demos & events."
                  />
                </label>
              </div>
            </section>

            <section className="product-form-section">
              <h3>Contact details</h3>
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
                    placeholder="+1 571 224 7360"
                  />
                </label>
                <label className="field">
                  <span>WhatsApp</span>
                  <input
                    value={form.whatsapp}
                    onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                    placeholder="+1 571 224 7360"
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
                    placeholder="https://dropv.com"
                  />
                </label>
                <label className="field">
                  <span>Map link</span>
                  <input
                    value={form.mapUrl}
                    onChange={(e) => setForm({ ...form, mapUrl: e.target.value })}
                    placeholder="Leave empty to link the address on Google Maps"
                  />
                </label>
              </div>
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Business hours</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setForm({ ...form, businessHours: [...form.businessHours, { label: '', hours: '' }] })}
                >
                  Add row
                </button>
              </div>
              {form.businessHours.length === 0 ? <p className="muted">None yet.</p> : null}
              {form.businessHours.map((row, index) => (
                <div key={`hours-${index}`} className="product-repeat-row">
                  <input
                    value={row.label}
                    placeholder="Mon – Fri"
                    onChange={(e) => {
                      const businessHours = [...form.businessHours];
                      businessHours[index] = { ...row, label: e.target.value };
                      setForm({ ...form, businessHours });
                    }}
                  />
                  <input
                    value={row.hours}
                    placeholder="9:00 AM – 6:00 PM"
                    onChange={(e) => {
                      const businessHours = [...form.businessHours];
                      businessHours[index] = { ...row, hours: e.target.value };
                      setForm({ ...form, businessHours });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() =>
                      setForm({ ...form, businessHours: form.businessHours.filter((_, i) => i !== index) })
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

            <section className="product-form-section">
              <div className="product-form-section-head">
                <h3>Social links</h3>
                <button
                  type="button"
                  className="secondary btn-compact"
                  onClick={() => setForm({ ...form, socialLinks: [...form.socialLinks, { platform: '', url: '' }] })}
                >
                  Add link
                </button>
              </div>
              {form.socialLinks.length === 0 ? <p className="muted">None yet.</p> : null}
              {form.socialLinks.map((row, index) => (
                <div key={`social-${index}`} className="product-repeat-row">
                  <input
                    value={row.platform}
                    placeholder="Instagram"
                    onChange={(e) => {
                      const socialLinks = [...form.socialLinks];
                      socialLinks[index] = { ...row, platform: e.target.value };
                      setForm({ ...form, socialLinks });
                    }}
                  />
                  <input
                    value={row.url}
                    placeholder="https://instagram.com/…"
                    onChange={(e) => {
                      const socialLinks = [...form.socialLinks];
                      socialLinks[index] = { ...row, url: e.target.value };
                      setForm({ ...form, socialLinks });
                    }}
                  />
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => setForm({ ...form, socialLinks: form.socialLinks.filter((_, i) => i !== index) })}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </section>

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
