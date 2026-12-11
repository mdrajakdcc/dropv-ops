import { useEffect, useState } from 'react';
import {
  CHECKLIST_LABELS,
  CHECKLIST_STAGE,
  CHECKLIST_TYPES,
  JOB_STATUSES,
  assigneeRoleFor,
  type ChecklistType,
} from '@dropv-ops/shared';
import { EmptyState } from '../../admin/EmptyState';

type Props = {
  job: any;
  checklists: any[];
  uploads: any[];
  userId: string;
  roles: string[];
  canEdit: boolean;
  canUpload: boolean;
  canPatchJob: boolean;
  canProvision: boolean;
  onToggle: (checklist: any, label: string, done: boolean) => void;
  onRequestPhotoUpload: (kind: string) => void;
  onSaveSerials: (boxSerial: string, tabletSerial: string) => Promise<void>;
  onProvision: () => Promise<void>;
};

const PHOTO_KIND: Record<ChecklistType, string> = {
  mechanical: 'mechanical_photo',
  hardware: 'hardware_photo',
  software: 'software_photo',
};

const STAGE_HINT: Record<ChecklistType, string> = {
  mechanical: 'Box structure, lockers, rubber, vents, hardware holes, paint and QA. A QA photo is required.',
  hardware: 'Electronics, wiring (multimeter), sensors, scanner, camera, connectivity. Box & tablet serials are required.',
  software: 'App, doors via app, parcel detection, OTP and PIN. Completing this marks the box ready.',
};

function uploadSrc(u: any) {
  const p = u.url || u.path || '';
  if (!p) return '';
  if (p.startsWith('http') || p.startsWith('/')) return p;
  return `/uploads/${p}`;
}

/** Mirrors the API rule: admin, or the assigned person with the right role during that stage. */
function canEditType(type: ChecklistType, job: any, userId: string, roles: string[]) {
  if (roles.includes('admin')) return true;
  const stage = CHECKLIST_STAGE[type];
  if (job.status !== stage) return false;
  const role = assigneeRoleFor(stage);
  if (!role || !roles.includes(role)) return false;
  const assignee = String(job.engineerId?._id || job.engineerId || '');
  return Boolean(assignee) && assignee === userId;
}

export function JobChecklistPanel(props: Props) {
  const {
    job,
    checklists,
    uploads,
    userId,
    roles,
    canEdit,
    canUpload,
    canPatchJob,
    canProvision,
    onToggle,
    onRequestPhotoUpload,
    onSaveSerials,
    onProvision,
  } = props;
  const [boxSerial, setBoxSerial] = useState(job.deviceSerial || '');
  const [tabletSerial, setTabletSerial] = useState(job.inventorySerial || '');
  const [serialBusy, setSerialBusy] = useState(false);
  const [provisionBusy, setProvisionBusy] = useState(false);

  useEffect(() => {
    setBoxSerial(job.deviceSerial || '');
    setTabletSerial(job.inventorySerial || '');
  }, [job.deviceSerial, job.inventorySerial]);

  const byType = new Map<string, any>(checklists.map((cl) => [cl.type, cl]));
  const statusIdx = JOB_STATUSES.indexOf(job.status);

  if (!checklists.length) {
    return (
      <div className="adm-card">
        <EmptyState title="No checklists yet" body="Checklists are created when the order is confirmed." />
      </div>
    );
  }

  return (
    <div className="jd-checklist-grid">
      {CHECKLIST_TYPES.map((type) => {
        const cl = byType.get(type);
        if (!cl) return null;
        const stage = CHECKLIST_STAGE[type];
        const stageIdx = JOB_STATUSES.indexOf(stage);
        const phase = statusIdx < stageIdx ? 'upcoming' : statusIdx === stageIdx ? 'active' : 'past';
        const editable = canEdit && canEditType(type, job, userId, roles);
        const total = cl.items?.length || 0;
        const done = (cl.items || []).filter((i: any) => i.done).length;
        const pct = total ? Math.round((done / total) * 100) : 0;
        const photos = uploads.filter((u) => u.kind === PHOTO_KIND[type]);
        const lockedHint =
          phase === 'upcoming'
            ? 'Opens when the job reaches this stage'
            : phase === 'past'
              ? 'Stage completed'
              : editable
                ? null
                : 'Only the assigned person can tick items';

        return (
          <section
            key={cl._id}
            className={`adm-card jd-checklist-card is-${phase}${cl.completed ? ' is-done' : ''}`}
          >
            <div className="adm-card-head">
              <div>
                <h2>
                  {CHECKLIST_LABELS[type]}
                  {cl.completed ? ' · Done' : ''}
                </h2>
                <p>
                  {done}/{total} complete{lockedHint ? ` · ${lockedHint}` : ''}
                </p>
              </div>
              {phase === 'active' && <span className="adm-badge">Current</span>}
            </div>
            <p className="muted" style={{ margin: '0 0 0.5rem', fontSize: '0.85rem' }}>
              {STAGE_HINT[type]}
            </p>
            <div className="jd-progress" aria-hidden>
              <span style={{ width: `${pct}%` }} />
            </div>

            <div className="jd-check-list">
              {(cl.items || []).map((item: any) => (
                <label key={item.label} className={`jd-check-item ${item.done ? 'on' : ''}`}>
                  <input
                    type="checkbox"
                    checked={!!item.done}
                    disabled={!editable}
                    onChange={(e) => editable && onToggle(cl, item.label, e.target.checked)}
                  />
                  <span>{item.label}</span>
                </label>
              ))}
            </div>

            {type === 'hardware' && (phase !== 'upcoming' || job.deviceSerial) && (
              <div className="stack" style={{ gap: '0.5rem', marginTop: '0.75rem' }}>
                <span className="jd-meta-label">Serial numbers</span>
                <div className="dv-grid">
                  <input
                    value={boxSerial}
                    onChange={(e) => setBoxSerial(e.target.value)}
                    placeholder="Box serial"
                    disabled={!editable || !canPatchJob}
                  />
                  <input
                    value={tabletSerial}
                    onChange={(e) => setTabletSerial(e.target.value)}
                    placeholder="Tablet serial"
                    disabled={!editable || !canPatchJob}
                  />
                </div>
                {editable && canPatchJob && (
                  <div className="row">
                    <button
                      type="button"
                      className="secondary btn-compact"
                      disabled={
                        serialBusy ||
                        !boxSerial.trim() ||
                        !tabletSerial.trim() ||
                        (boxSerial === (job.deviceSerial || '') && tabletSerial === (job.inventorySerial || ''))
                      }
                      onClick={async () => {
                        setSerialBusy(true);
                        try {
                          await onSaveSerials(boxSerial.trim(), tabletSerial.trim());
                        } finally {
                          setSerialBusy(false);
                        }
                      }}
                    >
                      {serialBusy ? 'Saving…' : 'Save serials'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {type === 'software' && canProvision && job.deviceSerial && phase !== 'upcoming' && (
              <div className="row" style={{ marginTop: '0.75rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="secondary btn-compact"
                  disabled={provisionBusy}
                  onClick={async () => {
                    setProvisionBusy(true);
                    try {
                      await onProvision();
                    } finally {
                      setProvisionBusy(false);
                    }
                  }}
                >
                  {provisionBusy ? 'Registering…' : job.provisionedAt ? 'Re-register device' : 'Register device with dropV backend'}
                </button>
                {job.provisionedAt ? (
                  <span className="muted" style={{ fontSize: '0.85rem' }}>
                    Registered {new Date(job.provisionedAt).toLocaleString('en-US')}
                  </span>
                ) : null}
              </div>
            )}

            <div className="stack" style={{ gap: '0.4rem', marginTop: '0.75rem' }}>
              <span className="jd-meta-label">
                Photos{type === 'mechanical' ? ' (required)' : ''} · {photos.length}
              </span>
              {photos.length > 0 && (
                <div className="jd-vstep-photos">
                  {photos.map((u) => (
                    <a key={u._id} className="jd-vstep-thumb" href={uploadSrc(u)} target="_blank" rel="noreferrer">
                      <img src={uploadSrc(u)} alt={u.originalName || 'Photo'} loading="lazy" />
                    </a>
                  ))}
                </div>
              )}
              {canUpload && phase !== 'upcoming' && (editable || roles.includes('admin')) && (
                <div className="row">
                  <button
                    type="button"
                    className="secondary btn-compact"
                    onClick={() => onRequestPhotoUpload(PHOTO_KIND[type])}
                  >
                    Upload photo
                  </button>
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
