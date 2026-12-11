import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { API_BASE, getAccessToken } from '../../api';
import { toast } from '../Toast';

const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.gif,.webp,.heic,.heif';
const MAX_CATALOG_FILE_BYTES = 100 * 1024 * 1024;

const CATALOG_FILES = /\/api\/v1\/(website|public\/products)\/files\/([^/?#]+)/;

/** Rewrite /files/photo.jpg URLs that nginx otherwise serves as SPA static 404s. */
export function catalogMediaUrl(url: string, opts?: { preview?: boolean }): string {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return url;
  const match = url.match(CATALOG_FILES);
  let next = url;
  if (match) {
    let filename = match[2];
    try {
      filename = decodeURIComponent(filename);
    } catch {
      /* keep */
    }
    const path = match[1] === 'website' ? '/api/v1/website/file' : '/api/v1/public/products/file';
    next = `${path}?name=${encodeURIComponent(filename)}`;
    const originMatch = url.match(/^(https?:\/\/[^/]+)/i);
    if (originMatch) next = `${originMatch[1]}${next}`;
  }
  if (opts?.preview && !/[?&]preview=/.test(next)) {
    next = `${next}${next.includes('?') ? '&' : '?'}preview=1`;
  }
  return next;
}

export async function uploadProductImageFile(
  file: File,
  onProgress?: (percent: number) => void
): Promise<string> {
  if (file.size <= 0) throw new Error(`${file.name}: file is empty`);
  if (file.size > MAX_CATALOG_FILE_BYTES) throw new Error(`${file.name}: must be 100 MB or smaller`);

  const body = new FormData();
  body.append('file', file, file.name);
  const token = getAccessToken();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/website/uploads`);
    xhr.withCredentials = true;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable) return;
      onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.onerror = () => reject(new Error('Upload failed'));
    xhr.onload = () => {
      let data: any = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        reject(new Error('Upload failed'));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(data.message || `Upload failed (${xhr.status})`));
        return;
      }
      const url = data?.data?.url as string | undefined;
      if (!url) {
        reject(new Error('Upload did not return a file URL'));
        return;
      }
      onProgress?.(100);
      resolve(url);
    };
    xhr.send(body);
  });
}

function fileNameFromUrl(url: string) {
  try {
    const raw = decodeURIComponent(url.split('/').pop() || '');
    const cleaned = raw.replace(/^\d+-[0-9a-f-]{8,}-/i, '');
    return cleaned || 'Instruction guide.pdf';
  } catch {
    return 'Instruction guide.pdf';
  }
}

function PdfIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 3.75h7.2L19 8.7V20.25a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 20.25V5.25A1.5 1.5 0 0 1 7 3.75Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path d="M14 3.8V8.5h5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8.2 16.2h7.6M8.2 12.6h7.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function ImageIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="3" y="5" width="18" height="14" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8.5" cy="10" r="1.4" fill="currentColor" />
      <path d="M7 17.5 11.2 13l2.3 2.3L16 13.2 21 17.5" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function UploadProgressOverlay({ percent, label }: { percent: number; label?: string }) {
  return (
    <span className="product-media-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span className="product-media-progress-track">
        <span className="product-media-progress-fill" style={{ width: `${Math.max(2, percent)}%` }} />
      </span>
      <em>{label || `Uploading ${percent}%`}</em>
    </span>
  );
}

function LazyCatalogImg({
  src,
  localSrc,
  compact,
}: {
  src: string;
  localSrc?: string | null;
  compact?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(Boolean(localSrc));
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
    if (localSrc) {
      setReady(true);
      return;
    }
    setReady(false);
    const el = ref.current;
    if (!el) return;
    const root = el.closest('.adm-modal-body') as HTMLElement | null;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setReady(true);
        io.disconnect();
      },
      { root: root || null, rootMargin: '160px 0px', threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [src, localSrc]);

  useEffect(() => {
    const img = imgRef.current;
    if (!ready || !img?.complete) return;
    if (img.naturalWidth > 0) setLoaded(true);
    else setFailed(true);
  }, [ready, src, localSrc]);

  return (
    <span
      ref={ref}
      className={`product-media-lazy${compact ? ' is-compact' : ''}${loaded ? ' is-loaded' : ''}${failed ? ' is-failed' : ''}`}
    >
      {ready ? (
        <img
          ref={imgRef}
          src={localSrc || catalogMediaUrl(src, { preview: true })}
          alt=""
          loading="lazy"
          decoding="async"
          onLoad={() => {
            setFailed(false);
            setLoaded(true);
          }}
          onError={() => {
            setLoaded(false);
            setFailed(true);
          }}
        />
      ) : null}
      {!loaded ? (
        <span className="product-media-lazy-status" aria-live="polite">
          {failed ? null : <span className="product-media-lazy-spinner" aria-hidden />}
          <em>{failed ? 'Couldn’t load' : 'Loading…'}</em>
        </span>
      ) : null}
    </span>
  );
}

export function CatalogThumb({ src }: { src: string }) {
  return (
    <span className="product-thumb">
      <LazyCatalogImg src={src} compact />
    </span>
  );
}

type SingleProps = {
  label: string;
  value: string;
  onChange: (url: string) => void;
  compact?: boolean;
};

export function ProductImageField({ label, value, onChange, compact }: SingleProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [over, setOver] = useState(false);
  const [localSrc, setLocalSrc] = useState<string | null>(null);
  const localSrcRef = useRef(localSrc);
  localSrcRef.current = localSrc;

  useEffect(() => {
    return () => {
      if (localSrcRef.current) URL.revokeObjectURL(localSrcRef.current);
    };
  }, []);

  async function upload(file: File) {
    if (localSrc) URL.revokeObjectURL(localSrc);
    const preview = URL.createObjectURL(file);
    setLocalSrc(preview);
    setBusy(true);
    setProgress(0);
    try {
      onChange(await uploadProductImageFile(file, setProgress));
      toast.success('Image uploaded');
    } catch (err: any) {
      URL.revokeObjectURL(preview);
      setLocalSrc(null);
      toast.error(err.message || 'Upload failed');
    } finally {
      setBusy(false);
      setProgress(0);
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void upload(file);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void upload(file);
  }

  return (
    <div className={`product-media${compact ? ' is-compact' : ''}${value || localSrc ? ' has-image' : ''}${busy ? ' is-busy' : ''}${over ? ' is-over' : ''}`}>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="product-file-input"
        disabled={busy}
        onChange={onPick}
      />
      <button
        type="button"
        className="product-media-hit"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {value || localSrc ? (
          <LazyCatalogImg src={value || localSrc} localSrc={localSrc} />
        ) : (
          <span className="product-media-empty">
            <ImageIcon />
            <strong>{label}</strong>
            <em>Click or drop</em>
          </span>
        )}
        {busy ? <UploadProgressOverlay percent={progress} /> : null}
      </button>
      <div className="product-media-bar">
        <span>{label}</span>
        <div className="product-media-actions">
          <button type="button" className="secondary btn-compact" disabled={busy} onClick={() => inputRef.current?.click()}>
            {value ? 'Replace' : 'Upload'}
          </button>
          {value ? (
            <button
              type="button"
              className="secondary btn-compact"
              disabled={busy}
              onClick={() => {
                if (localSrc) URL.revokeObjectURL(localSrc);
                setLocalSrc(null);
                onChange('');
              }}
            >
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

type PdfProps = {
  label: string;
  value: string;
  onChange: (url: string) => void;
};

export function ProductPdfField({ label, value, onChange }: PdfProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [over, setOver] = useState(false);

  async function upload(file: File) {
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      toast.error('Upload a PDF');
      return;
    }
    setBusy(true);
    setProgress(0);
    try {
      onChange(await uploadProductImageFile(file, setProgress));
      toast.success('PDF uploaded');
    } catch (err: any) {
      toast.error(err.message || 'Upload failed');
    } finally {
      setBusy(false);
      setProgress(0);
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void upload(file);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void upload(file);
  }

  return (
    <div className={`product-media is-pdf${value ? ' has-file' : ''}${busy ? ' is-busy' : ''}${over ? ' is-over' : ''}`}>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="product-file-input"
        disabled={busy}
        onChange={onPick}
      />
      <button
        type="button"
        className="product-media-hit"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <span className="product-media-empty">
          <PdfIcon />
          <strong>{value ? fileNameFromUrl(value) : label}</strong>
          <em>{value ? 'PDF ready' : 'PDF only — click or drop'}</em>
        </span>
        {busy ? <UploadProgressOverlay percent={progress} /> : null}
      </button>
      <div className="product-media-bar">
        <span>{label}</span>
        <div className="product-media-actions">
          {value ? (
            <a className="secondary btn-compact" href={catalogMediaUrl(value)} target="_blank" rel="noreferrer">
              Open
            </a>
          ) : null}
          <button type="button" className="secondary btn-compact" disabled={busy} onClick={() => inputRef.current?.click()}>
            {value ? 'Replace' : 'Upload'}
          </button>
          {value ? (
            <button type="button" className="secondary btn-compact" disabled={busy} onClick={() => onChange('')}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

type ListProps = {
  label: string;
  values: string[];
  onChange: (urls: string[]) => void;
};

export function ProductImageList({ label, values, onChange }: ListProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [over, setOver] = useState(false);
  const [localSrcs, setLocalSrcs] = useState<Record<string, string>>({});
  const localSrcsRef = useRef(localSrcs);
  localSrcsRef.current = localSrcs;

  useEffect(() => {
    return () => {
      Object.values(localSrcsRef.current).forEach((src) => URL.revokeObjectURL(src));
    };
  }, []);

  async function uploadAll(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setProgress(0);
    const next = [...values];
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const preview = URL.createObjectURL(file);
        const url = await uploadProductImageFile(file, (pct) => {
          setProgress(Math.round(((i + pct / 100) / files.length) * 100));
        });
        setLocalSrcs((current) => ({ ...current, [url]: preview }));
        next.push(url);
      }
      onChange(next);
      toast.success(files.length === 1 ? 'Image uploaded' : `${files.length} images uploaded`);
    } catch (err: any) {
      onChange(next);
      toast.error(err.message || 'Upload failed');
    } finally {
      setBusy(false);
      setProgress(0);
    }
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    void uploadAll(files);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setOver(false);
    void uploadAll(Array.from(e.dataTransfer.files || []));
  }

  return (
    <div className={`product-media-list${busy ? ' is-busy' : ''}${over ? ' is-over' : ''}`}>
      <div className="product-media-list-head">
        <div>
          <strong>{label}</strong>
          <span>{values.length ? `${values.length} image${values.length === 1 ? '' : 's'}` : 'None yet'}</span>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          multiple
          className="product-file-input"
          disabled={busy}
          onChange={onPick}
        />
        <button type="button" className="secondary btn-compact" disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? `Uploading ${progress}%` : 'Add images'}
        </button>
      </div>
      {busy ? (
        <div className="product-media-list-progress">
          <UploadProgressOverlay percent={progress} />
        </div>
      ) : null}
      <ul
        className="product-media-thumbs"
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {values.map((url, index) => (
          <li key={`${url}-${index}`} className="product-media-thumb">
            <LazyCatalogImg src={url} localSrc={localSrcs[url]} />
            <button
              type="button"
              className="product-media-thumb-remove"
              onClick={() => {
                const local = localSrcs[url];
                if (local) URL.revokeObjectURL(local);
                setLocalSrcs((current) => {
                  const next = { ...current };
                  delete next[url];
                  return next;
                });
                onChange(values.filter((_, i) => i !== index));
              }}
              aria-label="Remove image"
            >
              Remove
            </button>
          </li>
        ))}
        <li>
          <button
            type="button"
            className="product-media-add"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            <PlusIcon />
            <span>{busy ? `${progress}%` : 'Add'}</span>
          </button>
        </li>
      </ul>
    </div>
  );
}
