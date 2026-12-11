import { FormEvent, useEffect, useState } from 'react';
import { toast } from '../Toast';
import { AdminModal } from '../admin/AdminModal';
import { QrImage } from './QrImage';
import { downloadQrPng } from './qr';
import { formatFileSize, shortUrlFor, type ShortLinkRow } from './types';

type Props = {
  open: boolean;
  file: File | null;
  title: string;
  saving: boolean;
  error: string;
  created: ShortLinkRow | null;
  onTitleChange: (title: string) => void;
  onClose: () => void;
  onCreate: (title: string) => Promise<void>;
  onCopy: (url: string) => void;
};

export function FileTitleModal({
  open,
  file,
  title,
  saving,
  error,
  created,
  onTitleChange,
  onClose,
  onCreate,
  onCopy,
}: Props) {
  const [localTitle, setLocalTitle] = useState(title);

  useEffect(() => {
    if (open && !created) setLocalTitle(title);
  }, [open, created, title]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next = localTitle.trim();
    onTitleChange(next);
    await onCreate(next);
  }

  const createdUrl = created ? shortUrlFor(created.slug) : '';

  return (
    <AdminModal
      open={open}
      title={created ? 'File QR ready' : 'Name this file'}
      description={
        created
          ? 'Copy the URL or download the QR code. Scanning it downloads the file.'
          : 'Give the file a title. A short URL and QR code will be generated.'
      }
      onClose={onClose}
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
            <button type="button" className="secondary btn-compact" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form className="stack" onSubmit={submit}>
          {file ? (
            <p className="muted sl-file-meta">
              {file.name} · {formatFileSize(file.size)}
            </p>
          ) : null}
          <label className="field">
            <span>Title</span>
            <input
              required
              maxLength={200}
              value={localTitle}
              onChange={(e) => {
                setLocalTitle(e.target.value);
                onTitleChange(e.target.value);
              }}
              placeholder="Brochure"
            />
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="adm-actions adm-actions-row">
            <button type="submit" className="btn-compact" disabled={saving || !localTitle.trim()}>
              {saving ? 'Uploading…' : 'Create QR'}
            </button>
          </div>
        </form>
      )}
    </AdminModal>
  );
}
