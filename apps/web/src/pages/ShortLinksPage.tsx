import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { CreateShortLinkModal } from '../components/shortLinks/CreateShortLinkModal';
import { FileDropZone } from '../components/shortLinks/FileDropZone';
import { FileTitleModal } from '../components/shortLinks/FileTitleModal';
import { downloadQrPng } from '../components/shortLinks/qr';
import { ShortLinksTable } from '../components/shortLinks/ShortLinksTable';
import {
  canDeleteShortLink,
  formatFileSize,
  MAX_SHORT_LINK_FILE_BYTES,
  shortUrlFor,
  titleFromFilename,
  type ShortLinkListData,
  type ShortLinkRow,
} from '../components/shortLinks/types';
import { toast } from '../components/Toast';

const PAGE_SIZE = 20;

export function ShortLinksPage() {
  const { user } = useAuth();
  const canRead = Boolean(user);
  const canCreate = Boolean(user);

  const [items, setItems] = useState<ShortLinkRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [appliedQ, setAppliedQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [created, setCreated] = useState<ShortLinkRow | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [fileTitle, setFileTitle] = useState('');
  const [fileModalOpen, setFileModalOpen] = useState(false);
  const [fileSaving, setFileSaving] = useState(false);
  const [fileError, setFileError] = useState('');
  const [createdFile, setCreatedFile] = useState<ShortLinkRow | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (appliedQ.trim()) params.set('q', appliedQ.trim());
      const res = await api<{ data: ShortLinkListData }>(`/short-links?${params}`);
      setItems(res.data.items || []);
      setTotal(res.data.total ?? 0);
    } catch (err: any) {
      toast.error(err.message || 'Failed to load short links');
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [page, appliedQ]);

  useEffect(() => {
    if (canRead) load();
  }, [canRead, load]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  function search(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedQ(query);
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Short URL copied');
    } catch {
      toast.error('Could not copy');
    }
  }

  async function handleCreate(payload: {
    title: string;
    destinationUrl: string;
    slug?: string;
    expiresAt?: string | null;
  }) {
    setSaving(true);
    setFormError('');
    try {
      const res = await api<{ data: ShortLinkRow }>('/short-links', {
        method: 'POST',
        json: payload,
      });
      setCreated(res.data);
      toast.success('Short link created');
      await load();
    } catch (err: any) {
      setFormError(err.message || 'Could not create short link');
    } finally {
      setSaving(false);
    }
  }

  function handleFiles(files: File[]) {
    if (files.length !== 1) {
      toast.error('Drop one file at a time');
      return;
    }
    const file = files[0]!;
    if (file.size > MAX_SHORT_LINK_FILE_BYTES) {
      toast.error(`File must be ${formatFileSize(MAX_SHORT_LINK_FILE_BYTES)} or smaller`);
      return;
    }
    if (file.size <= 0) {
      toast.error('File is empty');
      return;
    }
    setPendingFile(file);
    setFileTitle(titleFromFilename(file.name));
    setFileError('');
    setCreatedFile(null);
    setFileModalOpen(true);
  }

  async function handleFileCreate(titleOverride?: string) {
    if (!pendingFile) return;
    const title = (titleOverride ?? fileTitle).trim();
    if (!title) {
      setFileError('Title is required');
      return;
    }
    setFileSaving(true);
    setFileError('');
    try {
      const form = new FormData();
      form.append('title', title);
      form.append('file', pendingFile);
      const done = await api<{ data: ShortLinkRow }>('/short-links/files', {
        method: 'POST',
        body: form,
      });
      setCreatedFile(done.data);
      toast.success('File QR created');
      await load();
    } catch (err: any) {
      setFileError(err.message || 'Could not upload file');
    } finally {
      setFileSaving(false);
    }
  }

  async function handleDelete(row: ShortLinkRow) {
    if (!window.confirm(`Delete “${row.title}”? /s/${row.slug} will stop working.`)) return;
    setBusyId(row._id);
    try {
      await api(`/short-links/${row._id}`, { method: 'DELETE' });
      toast.success('Short link deleted');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not delete');
    } finally {
      setBusyId(null);
    }
  }

  if (!canRead) {
    return null;
  }

  return (
    <div className="admin-page short-links-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">Tools</p>
          <h1 className="adm-title">URL &amp; QR</h1>
          <p className="adm-sub">
            Create a short URL and QR code from a link, or drop a file to generate a download QR.
          </p>
        </div>
        <div className="adm-header-actions">
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setCreated(null);
                setFormError('');
                setModalOpen(true);
              }}
            >
              New short link
            </button>
          )}
        </div>
      </header>

      {canCreate ? <FileDropZone onFiles={handleFiles} disabled={fileSaving} /> : null}

      <section className="adm-card">
        <form className="adm-toolbar" onSubmit={search}>
          <input
            className="adm-search"
            type="search"
            placeholder="Search title, slug, URL, or filename…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search short links"
          />
          <button type="submit" className="secondary btn-compact">
            Search
          </button>
        </form>
      </section>

      <ShortLinksTable
        items={items}
        loading={loading}
        page={Math.min(page, totalPages)}
        totalPages={totalPages}
        canDeleteRow={(row) => canDeleteShortLink(user, row)}
        busyId={busyId}
        onPageChange={setPage}
        onCopy={copyUrl}
        onDownloadQr={(row) =>
          downloadQrPng(shortUrlFor(row.slug), row.slug).catch(() =>
            toast.error('Could not download QR')
          )
        }
        onDelete={handleDelete}
      />

      <CreateShortLinkModal
        open={modalOpen}
        saving={saving}
        error={formError}
        created={created}
        onClose={() => {
          setModalOpen(false);
          setCreated(null);
          setFormError('');
        }}
        onCreate={handleCreate}
        onCopy={copyUrl}
      />

      <FileTitleModal
        open={fileModalOpen}
        file={pendingFile}
        title={fileTitle}
        saving={fileSaving}
        error={fileError}
        created={createdFile}
        onTitleChange={setFileTitle}
        onClose={() => {
          setFileModalOpen(false);
          setPendingFile(null);
          setFileTitle('');
          setFileError('');
          setCreatedFile(null);
        }}
        onCreate={handleFileCreate}
        onCopy={copyUrl}
      />
    </div>
  );
}
