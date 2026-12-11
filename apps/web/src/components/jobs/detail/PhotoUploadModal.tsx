import { ChangeEvent, useEffect, useId, useRef, useState } from 'react';
import { AdminModal } from '../../admin/AdminModal';

const IMG = 'image/*,.jpg,.jpeg,.png,.webp,.heic,.gif';

const KIND_META: Record<string, { title: string; description: string; accept: string }> = {
  mechanical_photo: {
    title: 'Upload mechanical QA photo',
    description: 'Photos of the finished box: structure, lockers, rubber seals, vents, holes and paint.',
    accept: IMG,
  },
  hardware_photo: {
    title: 'Upload hardware photo',
    description: 'Photos of the electronics, wiring and installed tablet.',
    accept: IMG,
  },
  software_photo: {
    title: 'Upload software photo',
    description: 'Screenshots or photos of the app running on the box.',
    accept: IMG,
  },
  delivery_photo: {
    title: 'Upload proof of delivery',
    description: 'Photo of the box at the customer’s address after delivery.',
    accept: IMG,
  },
};

type Props = {
  open: boolean;
  kind: string | null;
  busy?: boolean;
  onClose: () => void;
  onUpload: (files: File[], kind: string) => Promise<void> | void;
};

export function PhotoUploadModal({ open, kind, busy, onClose, onUpload }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const meta = kind ? KIND_META[kind] : null;

  useEffect(() => {
    if (!open) {
      setError(null);
      setPicked([]);
    }
  }, [open, kind]);

  async function startUpload(files: File[]) {
    if (!kind || !files.length) return;
    if (busy) {
      setError('Upload already in progress…');
      return;
    }
    setError(null);
    setPicked(files.map((f) => f.name));
    try {
      await onUpload(files, kind);
    } catch (err: any) {
      setError(err?.message || 'Upload failed');
    }
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const list = e.target.files;
    const files = list?.length ? Array.from(list) : [];
    // Reset so selecting the same file again still fires change
    e.target.value = '';
    if (!files.length) {
      setError('No file selected');
      return;
    }
    void startUpload(files);
  }

  return (
    <AdminModal
      open={open && Boolean(kind && meta)}
      title={meta?.title || 'Upload photo'}
      description={meta?.description}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="stack" style={{ gap: '1rem' }}>
        {error && (
          <p className="ss-error" role="alert">
            {error}
          </p>
        )}

        <div className={`jd-upload-drop${busy ? ' is-busy' : ''}`}>
          <input
            id={inputId}
            ref={inputRef}
            className="jd-file-input"
            type="file"
            accept={meta?.accept || 'image/*'}
            multiple
            disabled={busy}
            onChange={onFileChange}
          />
          <strong>{busy ? 'Uploading…' : 'Choose photos'}</strong>
          <span>
            {busy
              ? picked.length
                ? `Sending ${picked.join(', ')}`
                : 'Please wait'
              : 'Click here or use Browse — select one or more images'}
          </span>
        </div>

        <div className="adm-actions">
          <button type="button" className="secondary btn-compact" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-compact"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? 'Uploading…' : 'Browse files'}
          </button>
        </div>
      </div>
    </AdminModal>
  );
}
