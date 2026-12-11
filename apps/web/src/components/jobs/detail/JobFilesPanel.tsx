import { EmptyState } from '../../admin/EmptyState';

const KINDS = ['mechanical_photo', 'hardware_photo', 'software_photo', 'delivery_photo', 'document'] as const;

const KIND_LABELS: Record<(typeof KINDS)[number], string> = {
  mechanical_photo: 'Mechanical QA photo',
  hardware_photo: 'Hardware photo',
  software_photo: 'Software photo',
  delivery_photo: 'Proof of delivery',
  document: 'Document',
};

type Props = {
  uploads: any[];
  onUpload: (files: File[], kind: string) => void | Promise<void>;
  canUpload?: boolean;
};

export function JobFilesPanel({ uploads, onUpload, canUpload = true }: Props) {
  return (
    <section className="adm-card stack">
      <div className="adm-card-head">
        <div>
          <h2>Photos & documents</h2>
          <p>
            {uploads.length} file{uploads.length === 1 ? '' : 's'} attached
          </p>
        </div>
      </div>
      {canUpload && (
        <div className="jd-upload-grid">
          {KINDS.map((kind) => (
            <div key={kind} className="jd-upload-drop">
              <input
                className="jd-file-input"
                type="file"
                multiple
                accept={
                  kind === 'document'
                    ? undefined
                    : 'image/*,.jpg,.jpeg,.png,.webp,.heic,.gif'
                }
                onChange={(e) => {
                  const list = e.target.files;
                  const files = list?.length ? Array.from(list) : [];
                  e.target.value = '';
                  if (!files.length) return;
                  void onUpload(files, kind);
                }}
              />
              <strong>Upload {KIND_LABELS[kind]}</strong>
              <span>Click to choose one or more files</span>
            </div>
          ))}
        </div>
      )}
      {uploads.length === 0 ? (
        <EmptyState
          title="No files yet"
          body={canUpload ? 'Upload wall break/after photos or documents.' : 'No files attached to this job.'}
        />
      ) : (
        <ul className="jd-file-list">
          {uploads.map((u) => (
            <li key={u._id}>
              <a href={u.path} target="_blank" rel="noreferrer">
                {u.originalName}
              </a>
              <span className="adm-badge">{u.kind?.replaceAll('_', ' ')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
