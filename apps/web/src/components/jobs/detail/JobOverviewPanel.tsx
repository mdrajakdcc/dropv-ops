import { useState } from 'react';
import { STAGE_META, formatUsPhoneDisplay } from '@dropv-ops/shared';
import { Avatar } from '../../admin/Avatar';
import { CopyMapsLink } from '../../CopyMapsLink';
import { googleMapsLinkFromLocation } from '../../../lib/googleMaps';
import { JobCapabilities } from '../jobCapabilities';
import { formatUsAddress, jobAddress, statusLabel } from '../types';
import { JobPipelineStepper } from './JobPipelineStepper';
import { JobProductPayment } from './JobProductPayment';
import { NextStepPanel, Readiness, type NextStepActions } from './NextStepPanel';
import { JobSignaturePreview } from './SignaturePad';

const AUDIT_LABELS: Record<string, string> = {
  create: 'Created',
  update: 'Details updated',
  assign: 'Assignee updated',
  win: 'Converted to order',
  lead_payment: 'Payment recorded on lead',
  status_advance: 'Stage advanced',
  status_send_back: 'Sent back',
  claim: 'Job claimed',
  customer_signature: 'Customer signed & acknowledged',
  schedule: 'Delivery scheduled',
  delivery_slots_proposed: 'Delivery times offered',
  delivery_confirmed: 'Delivery time confirmed',
  provision: 'Device registered',
  website_order_create: 'Website order received',
  manual_payment: 'Payment recorded',
  payment_link_sent: 'Payment link emailed',
  stripe_payment: 'Stripe payment received',
};

function stageName(status?: string | null) {
  if (!status) return null;
  return (STAGE_META as any)[status]?.label || statusLabel(status);
}

function formatAuditWhen(iso: string | Date) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '—', time: '' };
  return {
    date: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    time: d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
  };
}

function auditPhase(a: any): 'lead' | 'job' {
  return a.resource === 'leads' ? 'lead' : 'job';
}

function describeAudit(a: any): { title: string; detail: string | null } {
  const action = String(a.action || '');
  const after = a.after || {};
  const before = a.before || {};
  const resource = a.resource || 'jobs';
  const title =
    resource === 'leads' && action === 'create'
      ? 'Lead created'
      : resource === 'leads' && action === 'update'
        ? 'Lead updated'
        : resource === 'jobs' && action === 'create'
          ? 'Order created'
          : AUDIT_LABELS[action] || action.replaceAll('_', ' ');

  if (action === 'create' && resource === 'leads') {
    return {
      title,
      detail: after.source ? `Source: ${String(after.source).replaceAll('_', ' ')}` : null,
    };
  }
  if (action === 'win') {
    return { title, detail: `Order opened at ${stageName(after.jobStatus) || 'Order Received'}` };
  }
  if (action === 'lead_payment' || action === 'manual_payment') {
    const status = after.paymentStatus || after.status;
    return { title, detail: status ? `Payment ${String(status).replaceAll('_', ' ')}` : null };
  }
  if (action === 'status_advance' || action === 'status_send_back') {
    const from = stageName(before.status);
    const to = stageName(after.status);
    if (after.status === 'completed') return { title: 'Order completed', detail: from ? `From ${from}` : null };
    const verb = action === 'status_send_back' ? 'Sent back to' : 'Moved to';
    const reason = after.reason ? ` — ${after.reason}` : '';
    if (to) return { title: `${verb} ${to}`, detail: from ? `From ${from}${reason}` : reason || null };
  }
  if (action === 'delivery_confirmed' || action === 'schedule') {
    const when = after.startAt || after.scheduledDate;
    const by = after.by ? ` · by ${after.by}` : '';
    return {
      title,
      detail: when
        ? `${new Date(when).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}${by}`
        : by.replace(' · ', '') || null,
    };
  }
  if (action === 'delivery_slots_proposed') {
    const n = Array.isArray(after.slots) ? after.slots.length : after.count;
    return { title, detail: n ? `${n} option${n === 1 ? '' : 's'} sent to customer` : null };
  }
  if (action === 'payment_link_sent') {
    const to = after.to ? ` → ${after.to}` : '';
    return {
      title: after.emailed === false ? 'Payment link created' : 'Payment link emailed',
      detail: to || null,
    };
  }
  if (action === 'stripe_payment') {
    return { title, detail: after.paymentStatus || 'paid' };
  }
  if (action === 'customer_signature') {
    return { title, detail: after.signedByName ? `Signed by ${after.signedByName}` : null };
  }
  return { title, detail: null };
}

type Props = NextStepActions & {
  /** Open a read-only review of a completed / current stage */
  onStageClick?: (status: string) => void;
  job: any;
  customer: any;
  audit: any[];
  assignees: any[];
  readiness: Readiness | null;
  isAdmin: boolean;
  assigneeId: string;
  requestBusy: boolean;
  canAdvanceNext: boolean;
  caps: JobCapabilities;
  onSendPaymentLink?: () => void;
  paymentLinkBusy?: boolean;
  uploads?: any[];
};

export function JobOverviewPanel(props: Props) {
  const { job, customer, audit, readiness, caps, onSendPaymentLink, paymentLinkBusy } = props;
  const leadNotes =
    typeof job?.leadId === 'object' && job?.leadId?.notes ? String(job.leadId.notes).trim() : '';
  const hideLeadNotes =
    Boolean(job?.stripeCheckoutSessionId) ||
    /^website order\b/i.test(leadNotes) ||
    /stripe session/i.test(leadNotes);
  const customerType = String(customer?.type || 'individual');
  const address = jobAddress(job);
  const fullAddress = formatUsAddress(address);
  const mapsPin = customer?.mapsPin;
  const mapsPinUrl = googleMapsLinkFromLocation({
    url: mapsPin?.url,
    lat: mapsPin?.lat,
    lng: mapsPin?.lng,
    address: fullAddress,
  });
  const [showAllAudit, setShowAllAudit] = useState(false);
  const AUDIT_PREVIEW = 4;
  const auditVisible =
    showAllAudit || audit.length <= AUDIT_PREVIEW
      ? audit
      : audit.slice(Math.max(0, audit.length - AUDIT_PREVIEW));
  const auditHiddenCount = Math.max(0, audit.length - auditVisible.length);

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <section className="adm-card jd-stepper-card">
        <JobPipelineStepper currentStatus={job.status} onStageClick={props.onStageClick} />
      </section>

      <JobProductPayment
        job={job}
        caps={caps}
        onSendPaymentLink={onSendPaymentLink}
        paymentLinkBusy={paymentLinkBusy}
      />

      <div className="jd-overview">
        <div className="jd-overview-main stack" style={{ gap: '1rem' }}>
          <section className="adm-card stack">
            {caps.canAdvance ? (
              <NextStepPanel {...props} />
            ) : (
              <div>
                <div className="adm-card-head" style={{ marginBottom: 0 }}>
                  <div>
                    <h2>Status</h2>
                    <p>Current pipeline stage</p>
                  </div>
                </div>
                <span className="adm-badge">{statusLabel(job.status)}</span>
                {(STAGE_META as any)[job.status]?.description && (
                  <p className="muted" style={{ margin: '0.5rem 0 0', fontSize: '0.85rem' }}>
                    {(STAGE_META as any)[job.status].description}
                  </p>
                )}
                {readiness?.nextStatus && (
                  <p className="muted" style={{ margin: '0.35rem 0 0', fontSize: '0.85rem' }}>
                    Up next: {statusLabel(readiness.nextStatus)}
                  </p>
                )}
              </div>
            )}
          </section>
        </div>

        <aside className="jd-overview-aside stack" style={{ gap: '1rem' }}>
          <section className="adm-card jd-details-card stack">
            <div className="adm-card-head">
              <div>
                <h2>Customer</h2>
                <p>Contact and delivery address</p>
              </div>
            </div>

            <div className="jd-details-hero">
              <div className="adm-user-cell">
                <Avatar name={customer?.name || '?'} />
                <div className="adm-user-cell-meta">
                  <strong>{customer?.name || '—'}</strong>
                  <span>{fullAddress || 'No address set'}</span>
                  {mapsPinUrl ? <CopyMapsLink url={mapsPinUrl} /> : null}
                </div>
              </div>
              <div className="jd-details-chips">
                <span className="adm-badge">{customerType}</span>
                <span className="adm-badge">{job.source === 'website' ? 'Website order' : 'Manual order'}</span>
              </div>
            </div>

            <div className="jd-info-section">
              <h3>Contact</h3>
              <div className="jd-info-grid">
                <div>
                  <span>Email</span>
                  <strong>
                    {customer?.email ? (
                      <a className="jd-info-link" href={`mailto:${customer.email}`}>
                        {customer.email}
                      </a>
                    ) : (
                      '—'
                    )}
                  </strong>
                </div>
                <div>
                  <span>Phone</span>
                  <strong>
                    {customer?.phone ? (
                      <a className="jd-info-link" href={`tel:${customer.phone}`}>
                        {formatUsPhoneDisplay(customer.phone) || customer.phone}
                      </a>
                    ) : (
                      '—'
                    )}
                  </strong>
                </div>
                {customer?.companyName ? (
                  <div>
                    <span>Company</span>
                    <strong>{customer.companyName}</strong>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="jd-info-section">
              <h3>Delivery address</h3>
              <div className="jd-info-grid">
                <div className="jd-info-wide">
                  <span>Street</span>
                  <strong>{[address?.line1, address?.line2].filter(Boolean).join(', ') || '—'}</strong>
                </div>
                <div>
                  <span>City</span>
                  <strong>{address?.city || '—'}</strong>
                </div>
                <div>
                  <span>State / ZIP</span>
                  <strong>{[address?.state, address?.zip].filter(Boolean).join(' ') || '—'}</strong>
                </div>
                <div>
                  <span>Time zone</span>
                  <strong>{job.timezone || customer?.timezone || '—'}</strong>
                </div>
                {mapsPinUrl ? (
                  <div className="jd-info-wide">
                    <span>Map</span>
                    <strong>
                      <span className="jd-maps-actions">
                        <a className="jd-info-link" href={mapsPinUrl} target="_blank" rel="noreferrer">
                          Open in Google Maps
                        </a>
                        <CopyMapsLink url={mapsPinUrl} />
                      </span>
                    </strong>
                  </div>
                ) : null}
              </div>
            </div>

            {leadNotes && !hideLeadNotes ? (
              <div className="jd-info-section">
                <h3>Lead notes</h3>
                <p className="jd-lead-notes">{leadNotes}</p>
              </div>
            ) : null}

            {job?.status === 'completed' ? (
              <div className="jd-info-section">
                <h3>Customer signature</h3>
                <JobSignaturePreview job={job} />
              </div>
            ) : null}
          </section>

          {caps.canViewAudit && (
            <section className="adm-card jd-audit-card stack">
              <div className="adm-card-head">
                <div>
                  <h2>Activity</h2>
                  <p>From order through completion</p>
                </div>
              </div>
              {audit.length > 0 ? (
                <>
                  {!showAllAudit && auditHiddenCount > 0 && (
                    <p className="jd-audit-preview-note muted">
                      Showing latest {auditVisible.length} of {audit.length}
                    </p>
                  )}
                  <ol className="jd-audit-timeline">
                    {auditVisible.map((a, idx) => {
                      const { title, detail } = describeAudit(a);
                      const { date, time } = formatAuditWhen(a.createdAt);
                      const actor = a.actorId?.name || a.actorId?.email || null;
                      const phase = auditPhase(a);
                      const latest = idx === auditVisible.length - 1;
                      return (
                        <li
                          key={a._id || `${phase}-${a.createdAt}-${idx}`}
                          className={`jd-audit-item${latest ? ' is-latest' : ''}`}
                        >
                          <div className="jd-audit-rail" aria-hidden>
                            <span className="jd-audit-dot" />
                            <span className="jd-audit-line" />
                          </div>
                          <div className="jd-audit-body">
                            <div className="jd-audit-when">
                              <strong>{date}</strong>
                              <span>{time}</span>
                              <span className={`jd-audit-phase is-${phase}`}>
                                {phase === 'lead' ? 'Lead' : 'Order'}
                              </span>
                            </div>
                            <div className="jd-audit-copy">
                              <strong>{title}</strong>
                              {detail && <span>{detail}</span>}
                              {actor && <em>by {actor}</em>}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  {audit.length > AUDIT_PREVIEW && (
                    <button
                      type="button"
                      className="btn-compact secondary jd-audit-more"
                      aria-expanded={showAllAudit}
                      onClick={() => setShowAllAudit((v) => !v)}
                    >
                      {showAllAudit ? 'Show less' : `See more (${auditHiddenCount} earlier)`}
                    </button>
                  )}
                </>
              ) : (
                <div className="muted" style={{ fontSize: '0.88rem' }}>
                  No activity yet
                </div>
              )}
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
