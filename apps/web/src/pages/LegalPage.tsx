import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { ForbiddenPage } from '../permissions';
import { LegalEditor } from '../components/LegalEditor';
import { legalPageBySlug } from './legalPages';
import { emptySeo, SeoFields, seoFromRow, seoPayload, type SeoForm } from '../components/website/SeoFields';

type LegalRow = {
  _id: string;
  slug: string;
  title: string;
  content: string;
  status: boolean;
  seo?: SeoForm;
};

export function LegalPage() {
  const { slug = '' } = useParams();
  const meta = legalPageBySlug(slug);
  const { user } = useAuth();
  const isAdmin = (user?.roles || []).includes('admin');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState(meta?.title || '');
  const [content, setContent] = useState('');
  const [status, setStatus] = useState(true);
  const [seo, setSeo] = useState(emptySeo);

  const load = useCallback(async () => {
    if (!meta) return;
    setLoading(true);
    try {
      const res = await api<{ data: LegalRow }>(`/legal/${meta.slug}`);
      setTitle(res.data?.title || meta.title);
      setContent(res.data?.content || '');
      setStatus(res.data?.status !== false);
      setSeo(seoFromRow(res.data?.seo));
    } catch (err: any) {
      toast.error(err.message || `Could not load ${meta.title}`);
    } finally {
      setLoading(false);
    }
  }, [meta]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!meta) return;
    setSaving(true);
    try {
      await api(`/legal/${meta.slug}`, {
        method: 'PATCH',
        json: { title: title.trim() || meta.title, content, status, seo: seoPayload(seo) },
      });
      toast.success(`${meta.title} saved`);
    } catch (err: any) {
      toast.error(err.message || `Could not save ${meta.title}`);
    } finally {
      setSaving(false);
    }
  }

  if (!meta) return <Navigate to="/" replace />;
  if (!isAdmin) {
    return <ForbiddenPage message="Only administrators can manage the website catalog." />;
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Website</p>
          <h1 className="adm-title">{meta.title}</h1>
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
            <label className="field">
              <span>Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={meta.title} />
            </label>
            <label className="field-check">
              <input type="checkbox" checked={status} onChange={(e) => setStatus(e.target.checked)} />
              <span>Show on website</span>
            </label>
            <div className="field">
              <span>Content</span>
              <LegalEditor
                editorId={meta.slug}
                value={content}
                onChange={setContent}
                disabled={saving}
              />
            </div>
            <SeoFields value={seo} onChange={setSeo} />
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
