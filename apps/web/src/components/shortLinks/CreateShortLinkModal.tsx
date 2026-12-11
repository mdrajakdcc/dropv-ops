import { FormEvent, useEffect, useState } from 'react';
import { toast } from '../Toast';
import { AdminModal } from '../admin/AdminModal';
import { QrImage } from './QrImage';
import { downloadQrPng } from './qr';
import { shortUrlFor, type ShortLinkRow } from './types';

const emptyForm = {
  title: '',
  destinationUrl: '',
  slug: '',
  expiresAt: '',
};

type Props = {
  open: boolean;
  saving: boolean;
  error: string;
  created: ShortLinkRow | null;
  onClose: () => void;
  onCreate: (payload: {
    title: string;
    destinationUrl: string;
    slug?: string;
    expiresAt?: string | null;
  }) => Promise<void>;
  onCopy: (url: string) => void;
};

export function CreateShortLinkModal({
  open,
  saving,
  error,
  created,
  onClose,
  onCreate,
  onCopy,
}: Props) {
  const [form, setForm] = useState(emptyForm);

  useEffect(() => {
    if (open && !created) setForm(emptyForm);
  }, [open, created]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    await onCreate({
      title: form.title.trim(),
      destinationUrl: form.destinationUrl.trim(),
      slug: form.slug.trim() || undefined,
      expiresAt: form.expiresAt || null,
    });
  }

  function close() {
    setForm(emptyForm);
    onClose();
  }

  const createdUrl = created ? shortUrlFor(created.slug) : '';

  return (
    <AdminModal
      open={open}
      title={created ? 'Short link ready' : 'New short link'}
      description={
        created
          ? 'Copy the URL or download the QR code. The slug cannot be changed later.'
          : 'Turn a long URL into a short link and QR code.'
      }
      onClose={close}
    >
      {created ? (
        <div className="stack sl-created">
          <div className="sl-created-qr">
            <QrImage value={createdUrl} size={180} alt={`QR for ${created.title}`} />
          </div>
          <p>
            <strong>{created.title}</strong>
          </p>
          <p className="sl-created-url">{createdUrl}</p>
          <div className="adm-actions adm-actions-row">
            <button type="button" className="btn-compact" onClick={() => onCopy(createdUrl)}>
              Copy URL
            </button>
            <button
              type="button"
              className="secondary btn-compact"
              onClick={() =>
                downloadQrPng(createdUrl, created.slug).catch(() =>
                  toast.error('Could not download QR')
                )
              }
            >
              Download PNG
            </button>
            <button type="button" className="secondary btn-compact" onClick={close}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          <div className="adm-form-grid">
            <label className="field adm-span-2">
              <span>Title</span>
              <input
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="Summer campaign"
              />
            </label>
            <label className="field adm-span-2">
              <span>Long URL</span>
              <input
                required
                type="url"
                value={form.destinationUrl}
                onChange={(e) => setForm({ ...form, destinationUrl: e.target.value })}
                placeholder="https://example.com/very/long/path"
              />
            </label>
            <label className="field">
              <span>Custom slug (optional)</span>
              <input
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                placeholder="summer-sale"
                pattern="[A-Za-z0-9][A-Za-z0-9-]{1,47}"
                title="2–48 characters: letters, numbers, and hyphens"
              />
            </label>
            <label className="field">
              <span>Expiry (optional)</span>
              <input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
              />
            </label>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="adm-actions adm-actions-row">
            <button type="submit" className="btn-compact" disabled={saving}>
              {saving ? 'Creating…' : 'Create short link'}
            </button>
          </div>
        </form>
      )}
    </AdminModal>
  );
}
