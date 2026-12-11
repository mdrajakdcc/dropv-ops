import { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_TIMEZONE,
  DELIVERY_STATUS_LABELS,
  formatDateTime,
  formatWindow,
  utcToZonedParts,
  zonedTimeToUtc,
} from '@dropv-ops/shared';
import { api } from '../../../api';
import { toast } from '../../Toast';
import type { JobCapabilities } from '../jobCapabilities';
import { formatUsAddress, jobAddress } from '../types';
import { JobSignaturePreview } from './SignaturePad';
import { SignInPersonModal } from './SignInPersonModal';

type Slot = { date: string; from: string; to: string };

type Props = {
  job: any;
  schedule: any | null;
  caps: JobCapabilities;
  onChanged: () => Promise<void> | void;
};

const EMPTY_SLOT: Slot = { date: '', from: '09:00', to: '12:00' };

/** Common delivery windows offered as quick picks */
const WINDOW_PRESETS: Array<{ label: string; from: string; to: string }> = [
  { label: 'Morning', from: '09:00', to: '12:00' },
  { label: 'Afternoon', from: '12:00', to: '15:00' },
  { label: 'Late afternoon', from: '15:00', to: '18:00' },
];

function tomorrowIn(tz: string) {
  const { date } = utcToZonedParts(new Date(Date.now() + 86400000), tz);
  return date;
}

function slotToIso(s: Slot, tz: string) {
  return {
    startAt: zonedTimeToUtc(s.date, s.from, tz).toISOString(),
    endAt: zonedTimeToUtc(s.date, s.to, tz).toISOString(),
  };
}

function slotValid(s: Slot) {
  return Boolean(s.date && s.from && s.to && s.to > s.from);
}

function SlotEditor({
  slot,
  onChange,
  onRemove,
  minDate,
}: {
  slot: Slot;
  onChange: (s: Slot) => void;
  onRemove?: () => void;
  minDate: string;
}) {
  return (
    <div className="dv-slot-row">
      <input
        type="date"
        value={slot.date}
        min={minDate}
        onChange={(e) => onChange({ ...slot, date: e.target.value })}
        aria-label="Delivery date"
      />
      <input
        type="time"
        value={slot.from}
        step={900}
        onChange={(e) => onChange({ ...slot, from: e.target.value })}
        aria-label="From"
      />
      <span className="muted">to</span>
      <input
        type="time"
        value={slot.to}
        step={900}
        onChange={(e) => onChange({ ...slot, to: e.target.value })}
        aria-label="To"
      />
      <div className="dv-slot-presets">
        {WINDOW_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={`secondary btn-compact${slot.from === p.from && slot.to === p.to ? ' is-active' : ''}`}
            onClick={() => onChange({ ...slot, from: p.from, to: p.to })}
          >
            {p.label}
          </button>
        ))}
      </div>
      {onRemove ? (
        <button type="button" className="secondary btn-compact" onClick={onRemove} aria-label="Remove option">
          ✕
        </button>
      ) : null}
    </div>
  );
}

export function DeliveryPanel({ job, schedule, caps, onChanged }: Props) {
  const tz: string = job.timezone || job.customerId?.timezone || DEFAULT_TIMEZONE;
  const minDate = useMemo(() => tomorrowIn(tz), [tz]);
  const status: string = job.status;
  const canPropose = caps.canSchedule && status === 'box_ready';
  const canConfirm = caps.canSchedule && (status === 'box_ready' || status === 'delivery_scheduled');
  const canProgress =
    caps.canUpdateDelivery && (status === 'delivery_scheduled' || status === 'out_for_delivery');

  const [slots, setSlots] = useState<Slot[]>([{ ...EMPTY_SLOT, date: minDate }]);
  const [busy, setBusy] = useState<string | null>(null);
  const [drivers, setDrivers] = useState<Array<{ _id: string; name: string }>>([]);
  const [driverId, setDriverId] = useState<string>(
    String(schedule?.driverId?._id || schedule?.driverId || job.driverId?._id || job.driverId || '')
  );
  const [manual, setManual] = useState<Slot>({ ...EMPTY_SLOT, date: minDate });
  const [carrier, setCarrier] = useState(job.carrier || '');
  const [tracking, setTracking] = useState(job.trackingNumber || '');
  const [progressNote, setProgressNote] = useState('');
  const [signOpen, setSignOpen] = useState(false);
  const customerEmail: string = job.customerId?.email || '';

  useEffect(() => {
    if (!caps.canSchedule && !caps.canAssign) return;
    api<{ data: Array<{ _id: string; name: string }> }>('/users/assignees?role=driver')
      .then((r) => setDrivers(r.data))
      .catch(() => setDrivers([]));
  }, [caps.canSchedule, caps.canAssign]);

  async function run(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await onChanged();
    } catch (err: any) {
      toast.error(err.message || 'Something went wrong');
    } finally {
      setBusy(null);
    }
  }

  function proposeSlots() {
    const valid = slots.filter(slotValid);
    if (!valid.length) {
      toast.error('Add at least one valid time window');
      return;
    }
    return run(
      'propose',
      () =>
        api(`/jobs/${job._id}/delivery/propose-slots`, {
          method: 'POST',
          json: { slots: valid.map((s) => slotToIso(s, tz)), timezone: tz },
        }),
      'Delivery options emailed to the customer'
    );
  }

  function confirm(startAt: string, endAt: string) {
    return run(
      `confirm-${startAt}`,
      () =>
        api(`/jobs/${job._id}/delivery/confirm`, {
          method: 'POST',
          json: { startAt, endAt, driverId: driverId || null },
        }),
      status === 'box_ready' ? 'Delivery scheduled — customer emailed' : 'Delivery updated — customer emailed'
    );
  }

  function updateProgress(deliveryStatus: 'dispatched' | 'in_transit') {
    return run(
      deliveryStatus,
      () =>
        api(`/jobs/${job._id}/delivery/status`, {
          method: 'POST',
          json: {
            deliveryStatus,
            note: progressNote || undefined,
            carrier: carrier || undefined,
            trackingNumber: tracking || undefined,
          },
        }),
      `Marked ${DELIVERY_STATUS_LABELS[deliveryStatus] || deliveryStatus}`
    ).then(() => setProgressNote(''));
  }

  const address = formatUsAddress(jobAddress(job));
  const proposed: Array<{ startAt: string; endAt: string }> = job.proposedSlots || [];
  const history: any[] = [...(job.deliveryHistory || [])].reverse();
  const signed = Boolean(job.legalAcceptance?.signatureDataUrl);

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <section className="adm-card stack">
        <div className="adm-card-head">
          <div>
            <h2>Delivery</h2>
            <p>
              Customer time zone: <strong>{tz}</strong>
              {address ? ` · ${address}` : ''}
            </p>
          </div>
          <span className="adm-badge">{(DELIVERY_STATUS_LABELS as Record<string, string>)[job.deliveryStatus] || job.deliveryStatus || 'Pending'}</span>
        </div>

        {schedule?.startAt ? (
          <div className="dv-confirmed">
            <span className="jd-meta-label">Confirmed delivery window</span>
            <strong>{formatWindow(schedule.startAt, schedule.endAt, tz)}</strong>
            <span className="muted">
              {job.scheduleConfirmedBy === 'customer' ? 'Picked by the customer' : 'Confirmed by staff'}
              {job.scheduleConfirmedAt ? ` · ${formatDateTime(job.scheduleConfirmedAt, tz)}` : ''}
              {schedule.driverId?.name ? ` · Driver: ${schedule.driverId.name}` : ''}
            </span>
          </div>
        ) : (
          <p className="muted" style={{ margin: 0 }}>
            {status === 'box_ready'
              ? 'The box is ready. Offer the customer delivery windows, or confirm a time agreed by phone.'
              : ['order_received', 'order_confirmed', 'box_mechanical', 'box_hardware', 'box_software'].includes(status)
                ? 'Delivery can be scheduled once the box is ready.'
                : 'No delivery window on file.'}
          </p>
        )}

        {job.slotChangeRequest ? (
          <div className="dv-callout is-warn">
            <strong>Customer asked for a different time</strong>
            <span>“{job.slotChangeRequest}”</span>
          </div>
        ) : null}
      </section>

      {canPropose && (
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Offer delivery windows</h2>
              <p>
                The customer gets an email with these options and picks one. Times are in {tz}.
                {job.slotsProposedAt ? ` Last sent ${formatDateTime(job.slotsProposedAt, tz)}.` : ''}
              </p>
            </div>
          </div>
          {slots.map((s, i) => (
            <SlotEditor
              key={i}
              slot={s}
              minDate={minDate}
              onChange={(next) => setSlots((all) => all.map((x, j) => (j === i ? next : x)))}
              onRemove={slots.length > 1 ? () => setSlots((all) => all.filter((_, j) => j !== i)) : undefined}
            />
          ))}
          <div className="row">
            {slots.length < 5 && (
              <button
                type="button"
                className="secondary btn-compact"
                onClick={() => setSlots((all) => [...all, { ...EMPTY_SLOT, date: all[all.length - 1]?.date || minDate }])}
              >
                + Add option
              </button>
            )}
            <button type="button" className="btn-compact" disabled={busy === 'propose'} onClick={proposeSlots}>
              {busy === 'propose' ? 'Sending…' : job.slotsProposedAt ? 'Resend options to customer' : 'Email options to customer'}
            </button>
          </div>

          {proposed.length > 0 && (
            <div className="stack" style={{ gap: '0.4rem' }}>
              <span className="jd-meta-label">Options sent — confirm one on the customer’s behalf</span>
              {proposed.map((p) => (
                <div key={String(p.startAt)} className="dv-option">
                  <span>{formatWindow(p.startAt, p.endAt, tz)}</span>
                  <button
                    type="button"
                    className="secondary btn-compact"
                    disabled={Boolean(busy)}
                    onClick={() => confirm(new Date(p.startAt).toISOString(), new Date(p.endAt).toISOString())}
                  >
                    Confirm this time
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {canConfirm && (
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>{status === 'box_ready' ? 'Confirm a time agreed with the customer' : 'Reschedule'}</h2>
              <p>Use this when the customer agreed a time by phone or email. They get a confirmation email with a calendar invite.</p>
            </div>
          </div>
          <SlotEditor slot={manual} minDate={minDate} onChange={setManual} />
          <label className="stack" style={{ gap: '0.25rem' }}>
            <span className="jd-meta-label">Driver</span>
            <select value={driverId} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">Assign later</option>
              {drivers.map((d) => (
                <option key={d._id} value={d._id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button
              type="button"
              className="btn-compact"
              disabled={!slotValid(manual) || Boolean(busy)}
              onClick={() => {
                const iso = slotToIso(manual, tz);
                return confirm(iso.startAt, iso.endAt);
              }}
            >
              {status === 'box_ready' ? 'Confirm delivery' : 'Save new time'}
            </button>
          </div>
        </section>
      )}

      {(canProgress || history.length > 0) && (
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Delivery progress</h2>
              <p>Updates are emailed to the customer when the box goes out for delivery.</p>
            </div>
          </div>

          {canProgress && (
            <div className="stack" style={{ gap: '0.5rem' }}>
              <div className="dv-grid">
                <label className="stack" style={{ gap: '0.25rem' }}>
                  <span className="jd-meta-label">Carrier (optional)</span>
                  <input value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Own fleet, UPS, FedEx…" />
                </label>
                <label className="stack" style={{ gap: '0.25rem' }}>
                  <span className="jd-meta-label">Tracking number (optional)</span>
                  <input value={tracking} onChange={(e) => setTracking(e.target.value)} />
                </label>
              </div>
              <input
                value={progressNote}
                onChange={(e) => setProgressNote(e.target.value)}
                placeholder="Note (optional)"
              />
              <div className="row">
                {status === 'delivery_scheduled' && (
                  <button
                    type="button"
                    className="secondary btn-compact"
                    disabled={Boolean(busy) || job.deliveryStatus === 'dispatched'}
                    onClick={() => updateProgress('dispatched')}
                  >
                    Mark dispatched
                  </button>
                )}
                {status === 'out_for_delivery' && (
                  <button
                    type="button"
                    className="secondary btn-compact"
                    disabled={Boolean(busy) || job.deliveryStatus === 'in_transit'}
                    onClick={() => updateProgress('in_transit')}
                  >
                    Mark in transit
                  </button>
                )}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
                Use the Overview tab to move to “Out for delivery” or “Delivered” (needs a proof-of-delivery photo),
                or “Delivery failed / reschedule” to agree a new time.
              </p>
            </div>
          )}

          {history.length > 0 && (
            <ol className="jd-audit-timeline">
              {history.map((h, i) => (
                <li key={`${h.status}-${h.at}-${i}`} className={`jd-audit-item${i === 0 ? ' is-latest' : ''}`}>
                  <div className="jd-audit-rail" aria-hidden>
                    <span className="jd-audit-dot" />
                    <span className="jd-audit-line" />
                  </div>
                  <div className="jd-audit-body">
                    <div className="jd-audit-when">
                      <strong>{formatDateTime(h.at, tz)}</strong>
                    </div>
                    <div className="jd-audit-copy">
                      <strong>{(DELIVERY_STATUS_LABELS as Record<string, string>)[h.status] || h.status}</strong>
                      {h.note ? <span>{h.note}</span> : null}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {(status === 'delivered' || status === 'completed') && (
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Customer signature & acknowledgement</h2>
              <p>
                {signed
                  ? 'The customer signed and acknowledged receipt.'
                  : customerEmail
                    ? 'The customer was emailed a link to sign, or they can sign here in person.'
                    : 'No customer email on file — have the customer sign here in person.'}
              </p>
            </div>
            <span className={`adm-status ${signed ? 'on' : 'warn'}`}>{signed ? 'Signed' : 'Awaiting signature'}</span>
          </div>
          {!signed && (
            <dl className="jd-facts">
              <div>
                <dt>Delivered</dt>
                <dd>{job.deliveredAt ? formatDateTime(job.deliveredAt, tz) : '—'}</dd>
              </div>
              <div>
                <dt>Link sent</dt>
                <dd>{job.signatureRequestedAt ? formatDateTime(job.signatureRequestedAt, tz) : '—'}</dd>
              </div>
              <div>
                <dt>Reminder sent</dt>
                <dd>{job.signatureReminderSentAt ? formatDateTime(job.signatureReminderSentAt, tz) : 'Not yet'}</dd>
              </div>
            </dl>
          )}
          {signed ? (
            <JobSignaturePreview job={job} />
          ) : (
            caps.canSchedule || caps.canUpdateDelivery ? (
              <div className="row">
                {status === 'delivered' && (
                  <button type="button" className="btn-compact" onClick={() => setSignOpen(true)}>
                    Sign in person
                  </button>
                )}
                {customerEmail && (
                  <button
                    type="button"
                    className="secondary btn-compact"
                    disabled={busy === 'resend'}
                    onClick={() =>
                      run(
                        'resend',
                        async () => {
                          const r = await api<{ data: { email?: { status?: string } } }>(
                            `/jobs/${job._id}/signature/resend`,
                            { method: 'POST', json: {} }
                          );
                          const st = r.data?.email?.status;
                          if (st && st !== 'sent') throw new Error(`Signature email not sent (${st})`);
                        },
                        'Signature link emailed to the customer'
                      )
                    }
                  >
                    {busy === 'resend' ? 'Sending…' : 'Email signature link'}
                  </button>
                )}
              </div>
            ) : null
          )}
        </section>
      )}
      <SignInPersonModal
        open={signOpen}
        jobId={job._id}
        jobNumber={job.jobNumber}
        defaultName={job.customerId?.name || ''}
        onClose={() => setSignOpen(false)}
        onSigned={onChanged}
      />
    </div>
  );
}
