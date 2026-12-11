import { ReactNode } from 'react';
import { CHECKLIST_STAGE, CHECKLIST_TYPES, formatUsd, type ChecklistType } from '@dropv-ops/shared';
import { AdminModal } from '../../admin/AdminModal';
import { statusLabel } from '../types';

type Props = {
  /** Stage being reviewed, or null when closed */
  stage: string | null;
  job: any;
  customer: any;
  checklists: any[];
  uploads: any[];
  schedule: any;
  audit: any[];
  onClose: () => void;
};

const PHOTO_KIND: Record<ChecklistType, string> = {
  mechanical: 'mechanical_photo',
  hardware: 'hardware_photo',
  software: 'software_photo',
};

const ASSIGNEE_FIELD: Record<ChecklistType, string> = {
  mechanical: 'mechanicalAssigneeId',
  hardware: 'hardwareAssigneeId',
  software: 'softwareAssigneeId',
};

function when(value: unknown): string {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function personName(value: any): string {
  if (!value) return '—';
  if (typeof value === 'object') return value.name || value.email || '—';
  return '—';
}

function money(value: unknown): string {
  const n = Number(value);
  return Number.isFinite(n) && value !== null && value !== undefined && value !== '' ? formatUsd(n) : '—';
}

function text(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value).trim();
  return s || '—';
}

function Rows({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="jd-stage-review-rows">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="jd-stage-review-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Photos({ files }: { files: any[] }) {
  if (!files.length) return <p className="muted">No photos uploaded.</p>;
  return (
    <div className="jd-stage-review-photos">
      {files.map((u) =>
        String(u.mimeType || '').startsWith('image/') ? (
          <a key={u._id} href={u.path} target="_blank" rel="noreferrer" title={u.originalName}>
            <img src={u.path} alt={u.originalName || 'Photo'} loading="lazy" />
          </a>
        ) : (
          <a key={u._id} href={u.path} target="_blank" rel="noreferrer" className="jd-stage-review-file">
            {u.originalName || 'File'}
          </a>
        )
      )}
    </div>
  );
}

function checklistTypeForStage(stage: string): ChecklistType | null {
  return (CHECKLIST_TYPES as readonly ChecklistType[]).find((t) => CHECKLIST_STAGE[t] === stage) || null;
}

/** Read-only summary of what was filled in during a completed (or current) job stage. */
export function StageReviewModal({ stage, job, customer, checklists, uploads, schedule, audit, onClose }: Props) {
  if (!stage || !job) return null;

  const addr = job.deliveryAddress || {};
  const addressLine = [addr.line1, addr.line2, addr.city, [addr.state, addr.zip].filter(Boolean).join(' ')]
    .filter((p) => p && String(p).trim())
    .join(', ');

  // Who moved the job into this stage, and any send-backs touching it
  const entered = audit.filter((a) => a.action === 'status_advance' && a.after?.status === stage);
  const sentBack = (job.sendBackHistory || []).filter(
    (e: any) => e.fromStatus === stage || e.toStatus === stage
  );

  const sections: ReactNode[] = [];

  if (stage === 'order_received') {
    sections.push(
      <Section key="customer" title="Customer">
        <Rows
          rows={[
            ['Name', text(customer?.name)],
            ['Phone', text(customer?.phone)],
            ['Email', text(customer?.email)],
            ['Company', text(customer?.companyName)],
            ['Delivery address', text(addressLine)],
          ]}
        />
      </Section>,
      <Section key="product" title="Product">
        <Rows
          rows={[
            ['Product', text(job.productSlug || job.boxTypeCode)],
            ['Box type code', text(job.boxTypeCode)],
            ['Box colour', text(job.boxColorRal)],
            ['Door colour', text(job.doorColorRal)],
            ['Paint', text(job.paintType)],
          ]}
        />
      </Section>,
      <Section key="price" title="Price">
        <Rows
          rows={[
            ['Subtotal', money(job.orderSubtotal ?? job.amount)],
            ['Shipping', money(job.shipmentFee)],
            ['Sales tax', job.taxRate != null ? `${job.taxRate}% · ${money(job.taxAmount)}` : '—'],
            ['Total', money(job.orderTotal)],
            ['Order created', when(job.createdAt)],
          ]}
        />
      </Section>
    );
  }

  if (stage === 'order_confirmed') {
    sections.push(
      <Section key="payment" title="Payment">
        <Rows
          rows={[
            ['Payment type', text(job.paymentType)],
            ['Payment status', text(job.paymentStatus)],
            ['Deposit', job.paymentType === 'deposit' ? money(job.depositAmount) : '—'],
            ['Total', money(job.orderTotal)],
          ]}
        />
      </Section>
    );
  }

  const checklistType = checklistTypeForStage(stage);
  if (checklistType) {
    const cl = checklists.find((c) => c.type === checklistType);
    const items: any[] = cl?.items || [];
    sections.push(
      <Section key="checklist" title="Checklist">
        <Rows
          rows={[
            ['Assigned to', personName(job[ASSIGNEE_FIELD[checklistType]])],
            ['Completed', cl?.completed ? `${when(cl.completedAt)} · ${personName(cl.completedBy)}` : 'Not completed'],
          ]}
        />
        {items.length ? (
          <ul className="jd-stage-review-checklist">
            {items.map((item, idx) => (
              <li key={item._id || idx} className={item.done ? 'is-done' : ''}>
                <span aria-hidden>{item.done ? '✓' : '○'}</span>
                <span>{item.label}</span>
                {item.done && (
                  <small>
                    {personName(item.doneBy) !== '—' ? `${personName(item.doneBy)} · ` : ''}
                    {when(item.doneAt)}
                  </small>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No checklist items.</p>
        )}
      </Section>,
      <Section key="photos" title="Photos">
        <Photos files={uploads.filter((u) => u.kind === PHOTO_KIND[checklistType])} />
      </Section>
    );
    if (checklistType === 'hardware') {
      sections.push(
        <Section key="serials" title="Serials">
          <Rows rows={[['Box serial', text(job.deviceSerial)], ['Tablet serial', text(job.inventorySerial)]]} />
        </Section>
      );
    }
    if (checklistType === 'software') {
      sections.push(
        <Section key="provision" title="Provisioning">
          <Rows
            rows={[
              ['Provisioned', when(job.provisionedAt)],
              ['Device box ID', text(job.deviceBackendBoxId)],
            ]}
          />
        </Section>
      );
    }
  }

  if (stage === 'box_ready') {
    sections.push(
      <Section key="ready" title="Box">
        <Rows
          rows={[
            ['Box serial', text(job.deviceSerial)],
            ['Tablet serial', text(job.inventorySerial)],
            ['Provisioned', when(job.provisionedAt)],
          ]}
        />
      </Section>
    );
  }

  if (stage === 'delivery_scheduled') {
    sections.push(
      <Section key="slot" title="Delivery slot">
        <Rows
          rows={[
            ['Window', schedule ? `${when(schedule.startAt)} – ${when(schedule.endAt)}` : '—'],
            ['Driver', personName(schedule?.driverId || job.driverId)],
            ['Confirmed by', text(job.scheduleConfirmedBy || schedule?.confirmedBy)],
            ['Confirmed at', when(job.scheduleConfirmedAt)],
            ['Notes', text(schedule?.notes)],
          ]}
        />
      </Section>
    );
  }

  if (stage === 'out_for_delivery' || stage === 'delivered') {
    const history: any[] = job.deliveryHistory || [];
    sections.push(
      <Section key="delivery" title="Delivery">
        <Rows
          rows={[
            ['Driver', personName(job.driverId || schedule?.driverId)],
            ['Carrier', text(job.carrier)],
            ['Tracking number', text(job.trackingNumber)],
            ...(stage === 'delivered'
              ? ([
                  ['Arrived', when(job.arrivalCheckedInAt)],
                  ['Delivered', when(job.deliveredAt)],
                ] as Array<[string, ReactNode]>)
              : []),
          ]}
        />
        {history.length > 0 && (
          <ul className="jd-stage-review-checklist">
            {history.map((e, idx) => (
              <li key={idx} className="is-done">
                <span aria-hidden>•</span>
                <span>
                  {String(e.status || '').replaceAll('_', ' ')}
                  {e.note ? ` — ${e.note}` : ''}
                </span>
                <small>{when(e.at)}</small>
              </li>
            ))}
          </ul>
        )}
      </Section>
    );
    if (stage === 'delivered') {
      sections.push(
        <Section key="proof" title="Proof of delivery">
          <Photos files={uploads.filter((u) => u.kind === 'delivery_photo')} />
        </Section>
      );
    }
  }

  if (stage === 'completed') {
    const legal = job.legalAcceptance || {};
    sections.push(
      <Section key="signature" title="Customer signature">
        <Rows
          rows={[
            ['Signed by', text(legal.signedByName)],
            ['Signed at', when(legal.signedAt)],
            ['Completed', when(job.completedAt)],
          ]}
        />
        {(legal.signatureDataUrl || job.customerSignatureDataUrl) && (
          <img
            className="jd-stage-review-signature"
            src={legal.signatureDataUrl || job.customerSignatureDataUrl}
            alt="Customer signature"
          />
        )}
      </Section>
    );
  }

  sections.push(
    <Section key="history" title="Stage history">
      {entered.length || sentBack.length ? (
        <ul className="jd-stage-review-checklist">
          {entered.map((a, idx) => (
            <li key={a._id || `in-${idx}`} className="is-done">
              <span aria-hidden>→</span>
              <span>
                Moved here from {statusLabel(String(a.before?.status || ''))}
                {a.actorId?.name ? ` by ${a.actorId.name}` : ''}
              </span>
              <small>{when(a.createdAt)}</small>
            </li>
          ))}
          {sentBack.map((e: any, idx: number) => (
            <li key={`back-${idx}`}>
              <span aria-hidden>↩</span>
              <span>
                Sent back {statusLabel(e.fromStatus)} → {statusLabel(e.toStatus)}
                {e.reason ? ` — ${e.reason}` : ''}
              </span>
              <small>{when(e.at)}</small>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No stage moves recorded.</p>
      )}
    </Section>
  );

  return (
    <AdminModal
      open
      title={statusLabel(stage)}
      description={`${job.jobNumber} · details filled in at this stage`}
      onClose={onClose}
      wide
    >
      <div className="jd-stage-review">{sections}</div>
    </AdminModal>
  );
}
