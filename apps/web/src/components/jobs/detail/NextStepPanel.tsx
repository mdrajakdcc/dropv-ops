import { FormEvent, useMemo, useState } from 'react';
import { JOB_STATUSES, ROLE_NAMES, STAGE_META, type RoleKey } from '@dropv-ops/shared';
import { JobCapabilities } from '../jobCapabilities';
import { statusLabel } from '../types';
import { JobSignaturePreview } from './SignaturePad';

export type RequirementRow = {
  key: string;
  label: string;
  met: boolean;
  detail: string;
  tab: string;
  capability: string;
  ownerLabel: string;
};

export type Readiness = {
  currentStatus: string;
  nextStatus: string | null;
  path: string[];
  skippedStages: string[];
  stageOwner: string | null;
  requiresAssignee: boolean;
  requiredAssigneeRole?: string | null;
  sendBackTargets?: string[];
  requirements: RequirementRow[];
};

export type JobUpload = {
  _id: string;
  kind?: string;
  path?: string;
  url?: string;
  originalName?: string;
  mimeType?: string;
};

/** Callbacks the job page wires into the next-step card */
export type NextStepActions = {
  onAssigneeId: (v: string) => void;
  onAdvance: (toStatus: string) => void;
  onSendBack: (toStatus: string, reason: string) => Promise<void> | void;
  onNavigateTab: (tab: string) => void;
  onMarkPaid: () => void;
  onOpenPhotoUpload: (kind: string) => void;
};

type Props = NextStepActions & {
  job: any;
  readiness: Readiness | null;
  caps: JobCapabilities;
  isAdmin: boolean;
  assignees: any[];
  assigneeId: string;
  requestBusy: boolean;
  canAdvanceNext: boolean;
  uploads?: any[];
};

/** Requirements satisfied by a photo upload of a given kind */
const PHOTO_REQUIREMENTS: Record<string, string> = {
  mechanical_photo: 'mechanical_photo',
  delivery_proof: 'delivery_photo',
};

type StepState = 'met' | 'action' | 'waiting' | 'current';

function StepMarker({ index, state }: { index: number; state: StepState }) {
  if (state === 'met') {
    return (
      <span className="jd-step-marker is-met" aria-label={`Step ${index} done`}>
        <svg viewBox="0 0 12 12" width="14" height="14" aria-hidden="true">
          <path
            d="M2 6.5 5 9l5-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={`jd-step-marker ${state === 'current' ? 'is-current' : 'is-waiting'}`}
      aria-label={`Step ${index}`}
    >
      {index}
    </span>
  );
}

function roleLabel(role?: string | null) {
  if (!role) return 'person';
  return (ROLE_NAMES as Record<string, string>)[role as RoleKey] || role.replaceAll('_', ' ');
}

export function NextStepPanel(props: Props) {
  const {
    job,
    readiness,
    caps,
    isAdmin,
    assignees,
    assigneeId,
    requestBusy,
    canAdvanceNext,
    onAssigneeId,
    onAdvance,
    onSendBack,
    onNavigateTab,
    onMarkPaid,
    onOpenPhotoUpload,
  } = props;

  const [overrideStatus, setOverrideStatus] = useState('');
  const [sendBackTo, setSendBackTo] = useState('');
  const [sendBackReason, setSendBackReason] = useState('');
  const [sendBackBusy, setSendBackBusy] = useState(false);
  const rows = useMemo(
    () => (readiness?.requirements || []).filter((r) => r.key !== 'assignee'),
    [readiness]
  );

  if (!readiness || !readiness.nextStatus) {
    return (
      <div className="jd-next-done stack" style={{ gap: '0.75rem' }}>
        <div>
          <span className="adm-badge">Order completed</span>
          <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.9rem' }}>
            Delivered and acknowledged by the customer.
          </p>
        </div>
        <div>
          <strong style={{ fontSize: '0.85rem' }}>Customer signature</strong>
          <div style={{ marginTop: '0.45rem' }}>
            <JobSignaturePreview job={job} />
          </div>
        </div>
      </div>
    );
  }

  const next = readiness.nextStatus;
  const currentMeta = (STAGE_META as any)[job.status];
  const ownerLabel = roleLabel(currentMeta?.owner || readiness.stageOwner);
  const assigneeRoleLabel = roleLabel(readiness.requiredAssigneeRole);
  // Sales / CSR run intake (received → confirmed → box prep handoff); later stages are view-only
  const salesObserver =
    caps.salesHandoffOnly && job.status !== 'order_received' && job.status !== 'order_confirmed';
  const needsPersonPick = Boolean(readiness.requiresAssignee) && !salesObserver;
  const sendBackTargets = readiness.sendBackTargets || [];

  function canActOn(r: RequirementRow): boolean {
    if (r.key === 'payment_confirmed') return caps.canMarkPaid;
    if (salesObserver) return false;
    return Boolean((caps as any)[r.capability] ?? caps.canAdvance);
  }

  const firstUnmetKey = rows.find((r) => !r.met)?.key || null;
  const metCount = rows.filter((r) => r.met).length;
  const totalCount = rows.length;
  const remaining = totalCount - metCount;
  const allMet = remaining === 0;

  function stateFor(r: RequirementRow): StepState {
    if (r.met) return 'met';
    if (r.key !== firstUnmetKey) return 'action';
    return canActOn(r) ? 'current' : 'waiting';
  }

  function actionFor(r: RequirementRow): { label: string; run: () => void } | null {
    if (r.key === 'payment_confirmed') return { label: 'Mark paid', run: onMarkPaid };
    const photoKind = PHOTO_REQUIREMENTS[r.key];
    if (photoKind) return { label: 'Upload photo', run: () => onOpenPhotoUpload(photoKind) };
    if (r.key === 'legal_signed') return { label: 'Signature status', run: () => onNavigateTab('delivery') };
    if (r.key === 'delivery_slot') return { label: 'Schedule delivery', run: () => onNavigateTab('delivery') };
    if (r.key === 'device_serial') return { label: 'Enter serials', run: () => onNavigateTab('checklist') };
    if (r.key === 'order_details') return { label: 'Review', run: () => onNavigateTab('overview') };
    if (r.tab && r.tab !== 'overview') return { label: 'Go', run: () => onNavigateTab(r.tab) };
    return null;
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    if (salesObserver || !canAdvanceNext || !allMet) return;
    // Box Ready → Delivery Scheduled happens when a slot is confirmed (Delivery tab)
    if (next === 'delivery_scheduled') {
      onNavigateTab('delivery');
      return;
    }
    // Delivered → Completed happens when the customer signs
    if (next === 'completed' && !isAdmin) {
      onNavigateTab('delivery');
      return;
    }
    onAdvance(next!);
  }

  async function doSendBack() {
    if (!sendBackTo || sendBackReason.trim().length < 3) return;
    setSendBackBusy(true);
    try {
      await onSendBack(sendBackTo, sendBackReason.trim());
      setSendBackTo('');
      setSendBackReason('');
    } finally {
      setSendBackBusy(false);
    }
  }

  const ctaLabel =
    next === 'delivery_scheduled'
      ? 'Schedule delivery'
      : next === 'completed'
        ? isAdmin
          ? 'Complete order (admin)'
          : 'Awaiting customer signature'
        : `Proceed to ${statusLabel(next)}`;

  let stepIndex = 0;

  return (
    <form className="stack jd-next-step" onSubmit={submit}>
      <div className="jd-next-head">
        <div className="jd-next-copy">
          <span className="jd-meta-label">{salesObserver ? 'Pipeline progress' : 'Current stage'}</span>
          <h2>{currentMeta?.label || statusLabel(job.status)}</h2>
          <p className="muted">
            {salesObserver
              ? 'Handed off to the operations team — you can follow progress here.'
              : currentMeta?.description || 'Complete the requirements below to move forward.'}
          </p>
        </div>
        <span className="jd-approver-chip" title="Who drives this stage">
          {salesObserver ? 'View only' : canAdvanceNext ? `Driven by ${ownerLabel}` : `Waiting on ${ownerLabel}`}
        </span>
      </div>

      {totalCount > 0 || needsPersonPick ? (
        <>
          {totalCount > 0 && (
            <div className="jd-next-progress">
              <span>
                {metCount} of {totalCount} requirements met
              </span>
              <div className="jd-progress" aria-hidden>
                <span style={{ width: `${Math.round((metCount / totalCount) * 100)}%` }} />
              </div>
            </div>
          )}

          <ol className="jd-vstep-list">
            {rows.map((r) => {
              const state = stateFor(r);
              const action = state === 'current' ? actionFor(r) : null;
              return (
                <li key={r.key} className={`jd-vstep is-${state}`}>
                  <div className="jd-vstep-rail" aria-hidden>
                    <StepMarker index={++stepIndex} state={state} />
                    <span className="jd-vstep-line" />
                  </div>
                  <div className="jd-vstep-body">
                    <div className="jd-vstep-main">
                      <div className="jd-vstep-text">
                        <strong>{r.label}</strong>
                        <span>{state === 'action' ? 'Complete the previous step first' : r.detail}</span>
                      </div>
                      <div className="jd-vstep-actions">
                        {action && (
                          <button type="button" className="btn-compact jd-req-go" onClick={action.run}>
                            {action.label}
                          </button>
                        )}
                        {state === 'waiting' && (
                          <span className="jd-req-waiting">Waiting on {r.ownerLabel}</span>
                        )}
                        {state === 'met' && <span className="jd-vstep-done-label">Done</span>}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}

            {needsPersonPick && (
              <li className={`jd-vstep ${assigneeId ? 'is-met' : 'is-current'}`}>
                <div className="jd-vstep-rail" aria-hidden>
                  <StepMarker index={++stepIndex} state={assigneeId ? 'met' : 'current'} />
                  <span className="jd-vstep-line" />
                </div>
                <div className="jd-vstep-body">
                  <div className="jd-vstep-main">
                    <div className="jd-vstep-text">
                      <strong>{assigneeRoleLabel} for {statusLabel(next)}</strong>
                      <span>Leave on “Auto-assign” to pick the least-loaded {assigneeRoleLabel}</span>
                    </div>
                    <select
                      className="jd-req-person"
                      value={assigneeId}
                      onChange={(e) => onAssigneeId(e.target.value)}
                      disabled={!caps.canAssign && !isAdmin}
                    >
                      <option value="">Auto-assign</option>
                      {assignees.map((u) => (
                        <option key={u._id} value={u._id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </li>
            )}
          </ol>
        </>
      ) : (
        <div className="jd-empty-requirements">
          <span className="jd-empty-requirements-icon" aria-hidden="true">
            ✓
          </span>
          <div>
            <strong>No prerequisites</strong>
            <span>This stage is ready to proceed.</span>
          </div>
        </div>
      )}

      {salesObserver ? (
        <div className="jd-next-cta is-blocked is-view-only" role="status">
          <span>Operations team continues from here</span>
          <small>You can follow progress as each stage is completed.</small>
        </div>
      ) : (
        <button
          type="submit"
          className={canAdvanceNext && allMet ? 'jd-next-cta is-ready' : 'jd-next-cta is-blocked'}
          disabled={requestBusy || !canAdvanceNext || !allMet || (next === 'completed' && !isAdmin)}
          title={
            !canAdvanceNext
              ? `Only ${ownerLabel} can move this order forward`
              : !allMet
                ? `Complete ${remaining} remaining requirement${remaining === 1 ? '' : 's'} first`
                : undefined
          }
        >
          {requestBusy ? 'Working…' : ctaLabel}
        </button>
      )}

      {caps.canSendBack && sendBackTargets.length > 0 && !salesObserver && (
        <details className="jd-override">
          <summary>
            {job.status === 'delivery_scheduled' || job.status === 'out_for_delivery'
              ? 'Delivery failed / reschedule'
              : 'Found a problem? Send back for rework'}
          </summary>
          <div className="stack" style={{ marginTop: '0.5rem', gap: '0.5rem' }}>
            <select value={sendBackTo} onChange={(e) => setSendBackTo(e.target.value)}>
              <option value="">Send back to…</option>
              {sendBackTargets.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              placeholder="What needs fixing? (shared with the team; failed deliveries are emailed to the customer)"
              value={sendBackReason}
              onChange={(e) => setSendBackReason(e.target.value)}
            />
            <div className="row">
              <button
                type="button"
                className="secondary btn-compact"
                disabled={!sendBackTo || sendBackReason.trim().length < 3 || sendBackBusy}
                onClick={doSendBack}
              >
                {sendBackBusy ? 'Sending back…' : 'Send back'}
              </button>
            </div>
          </div>
        </details>
      )}

      {isAdmin && (
        <details className="jd-override">
          <summary>Admin override: jump to any stage</summary>
          <div className="row" style={{ marginTop: '0.5rem' }}>
            <select value={overrideStatus} onChange={(e) => setOverrideStatus(e.target.value)}>
              <option value="">Select stage…</option>
              {JOB_STATUSES.filter((s) => s !== job.status).map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secondary btn-compact"
              disabled={!overrideStatus || requestBusy}
              onClick={() => onAdvance(overrideStatus)}
            >
              Proceed
            </button>
          </div>
        </details>
      )}
    </form>
  );
}
