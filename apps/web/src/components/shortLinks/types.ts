import type { AuthUser } from '../../api';

export const MAX_SHORT_LINK_FILE_BYTES = 500 * 1024 * 1024;

export type ShortLinkKind = 'url' | 'file';

export type ShortLinkRow = {
  _id: string;
  title: string;
  destinationUrl: string;
  slug: string;
  kind?: ShortLinkKind;
  fileStatus?: 'pending' | 'ready' | null;
  originalName?: string | null;
  mimeType?: string | null;
  size?: number | null;
  expiresAt?: string | null;
  clickCount: number;
  createdBy?: { _id: string; id?: string; name: string; email?: string } | null;
  createdAt: string;
};

export type ShortLinkListData = {
  items: ShortLinkRow[];
  total: number;
  page: number;
  limit: number;
};

export function shortUrlFor(slug: string) {
  return `${window.location.origin}/s/${slug}`;
}

export function formatWhen(iso?: string | null) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export function truncateUrl(url: string, max = 48) {
  if (url.length <= max) return url;
  return `${url.slice(0, max - 1)}…`;
}

export function formatFileSize(bytes?: number | null) {
  if (bytes == null || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function titleFromFilename(name: string) {
  const base = name.split(/[/\\]/).pop() || name;
  const withoutExt = base.replace(/\.[^.]+$/, '').trim();
  return withoutExt || base;
}

export function canDeleteShortLink(user: AuthUser | null, row: ShortLinkRow) {
  if (!user) return false;
  if ((user.roles || []).includes('admin')) return true;
  const creatorId = row.createdBy?._id || row.createdBy?.id;
  return Boolean(creatorId && creatorId === user.id);
}

export function isFileLink(row: ShortLinkRow) {
  return row.kind === 'file';
}
