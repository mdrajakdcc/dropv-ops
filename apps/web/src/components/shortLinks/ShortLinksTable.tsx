import { EmptyState, SkeletonRows } from '../admin/EmptyState';
import { QrImage } from './QrImage';
import {
  formatFileSize,
  formatWhen,
  isFileLink,
  shortUrlFor,
  truncateUrl,
  type ShortLinkRow,
} from './types';

type Props = {
  items: ShortLinkRow[];
  loading: boolean;
  page: number;
  totalPages: number;
  canDeleteRow: (row: ShortLinkRow) => boolean;
  busyId: string | null;
  onPageChange: (page: number) => void;
  onCopy: (url: string) => void;
  onDownloadQr: (row: ShortLinkRow) => void;
  onDelete: (row: ShortLinkRow) => void;
};

export function ShortLinksTable({
  items,
  loading,
  page,
  totalPages,
  canDeleteRow,
  busyId,
  onPageChange,
  onCopy,
  onDownloadQr,
  onDelete,
}: Props) {
  if (loading && !items.length) {
    return (
      <div className="adm-card">
        <SkeletonRows rows={8} cols={7} />
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="adm-card">
        <EmptyState
          title="No short links yet"
          body="Create a short URL from a destination, or drop a file to generate a QR code."
        />
      </div>
    );
  }

  return (
    <section className="adm-card">
      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Title</th>
              <th>Short URL</th>
              <th>Destination</th>
              <th>QR</th>
              <th>Clicks</th>
              <th>Expires</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const shortUrl = shortUrlFor(row.slug);
              const expired = row.expiresAt ? new Date(row.expiresAt).getTime() <= Date.now() : false;
              const file = isFileLink(row);
              const allowDelete = canDeleteRow(row);
              return (
                <tr key={row._id}>
                  <td>
                    <div className="sl-title-cell">
                      <strong>{row.title}</strong>
                      <span className="adm-badge">{file ? 'File' : 'URL'}</span>
                    </div>
                  </td>
                  <td>
                    <div className="sl-url-cell">
                      <a href={shortUrl} target="_blank" rel="noreferrer">
                        /s/{row.slug}
                      </a>
                      <button
                        type="button"
                        className="secondary btn-compact"
                        onClick={() => onCopy(shortUrl)}
                      >
                        Copy
                      </button>
                    </div>
                  </td>
                  <td>
                    {file ? (
                      <div className="sl-dest sl-file-dest" title={row.originalName || undefined}>
                        <span>{row.originalName || 'Uploaded file'}</span>
                        {row.size != null ? (
                          <span className="muted">{formatFileSize(row.size)}</span>
                        ) : null}
                      </div>
                    ) : (
                      <a
                        className="sl-dest"
                        href={row.destinationUrl}
                        target="_blank"
                        rel="noreferrer"
                        title={row.destinationUrl}
                      >
                        {truncateUrl(row.destinationUrl)}
                      </a>
                    )}
                  </td>
                  <td>
                    <div className="sl-qr-cell">
                      <QrImage value={shortUrl} size={48} alt={`QR for ${row.title}`} />
                      <button
                        type="button"
                        className="secondary btn-compact"
                        onClick={() => onDownloadQr(row)}
                      >
                        PNG
                      </button>
                    </div>
                  </td>
                  <td>{row.clickCount ?? 0}</td>
                  <td>
                    <span className={expired ? 'adm-status off' : undefined}>
                      {expired ? 'Expired' : formatWhen(row.expiresAt)}
                    </span>
                  </td>
                  <td>
                    <div className="adm-user-cell-meta">
                      <span>{formatWhen(row.createdAt)}</span>
                      {row.createdBy?.name ? <span>{row.createdBy.name}</span> : null}
                    </div>
                  </td>
                  <td>
                    {allowDelete ? (
                      <div className="adm-row-actions">
                        <button
                          type="button"
                          className="danger btn-compact"
                          disabled={busyId === row._id}
                          onClick={() => onDelete(row)}
                        >
                          {busyId === row._id ? '…' : 'Delete'}
                        </button>
                      </div>
                    ) : (
                      <span className="muted">View only</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="adm-pagination">
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page <= 1 || loading}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        <span className="muted">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          className="secondary btn-compact"
          disabled={page >= totalPages || loading}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </section>
  );
}
