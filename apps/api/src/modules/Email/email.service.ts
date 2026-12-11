import {
  BRAND,
  STAGE_META,
  US_TIMEZONES,
  formatDateTime,
  formatWindow,
  formatUsPhoneDisplay,
  productLabelFromJob,
  timezoneForState,
  type JobStatus,
} from '@dropv-ops/shared';
import { logger } from '../../core/logger';
import { sendEmail } from '../Integrations/mail.service';
import { Customer } from '../Customers/customer.model';
import { User } from '../Users/user.model';
import { Job, IJob, Schedule } from '../Jobs/job.model';
import { EmailLog, getEmailSettings } from './email.model';
import {
  renderCustomerEmail,
  type CustomerEmailContext,
  type CustomerEmailEvent,
} from './templates/customer';
import { issuePublicLink } from '../CustomerPortal/publicToken.model';
import { deliveryIcs } from './ics';
import { renderDeliveryReceiptPdf } from './deliveryReceipt.pdf';

export const DELIVERY_ACKNOWLEDGEMENT =
  `I confirm that I received the ${BRAND.productName} listed above in good condition, ` +
  `that the delivery was completed at the address shown, and that I have reviewed the ` +
  `box for visible damage. I agree to the ${BRAND.name} terms of sale and warranty.`;

function timezoneLabel(tz: string) {
  const hit = US_TIMEZONES.find((t) => t.tz === tz);
  return hit ? `${hit.label.replace(/\s*\(.*\)/, '')} Time` : tz;
}

export async function jobTimezone(job: IJob): Promise<string> {
  if (job.timezone) return job.timezone;
  const customer = await Customer.findById(job.customerId).select('timezone state').lean();
  return customer?.timezone || timezoneForState(job.deliveryAddress?.state || customer?.state);
}

function formatAddress(a: {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
}) {
  const street = [a.line1, a.line2].filter(Boolean).join(', ');
  const cityLine = [a.city, [a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [street, cityLine].filter(Boolean).join(', ');
}

/** Order money figures from the job (stored in dollars). */
export function jobTotals(job: IJob) {
  const items = (job.orderItems || []).map((i) => ({
    name: i.name,
    qty: i.qty,
    lineTotal: i.lineTotal,
  }));
  const subtotal =
    job.orderSubtotal ?? (items.length ? items.reduce((s, i) => s + i.lineTotal, 0) : job.amount);
  const discount = job.promoDiscount || 0;
  const shipping = job.shipmentFee || 0;
  const taxAmount = job.taxAmount || 0;
  const total = job.orderTotal ?? Math.max(0, subtotal - discount + shipping + taxAmount);
  const amountPaid =
    job.paymentStatus === 'paid'
      ? total
      : job.paymentStatus === 'partial'
        ? job.depositAmount || job.stripeAmount || 0
        : 0;
  return { items, subtotal, discount, shipping, taxAmount, total, amountPaid };
}

/** Build the template context from a job. Issues fresh portal links when asked. */
export async function buildEmailContext(
  job: IJob,
  opts: {
    withScheduleLink?: boolean;
    withSignLink?: boolean;
    paymentUrl?: string;
    reason?: string;
  } = {}
): Promise<{ ctx: CustomerEmailContext; to: string; schedule: any; address: string }> {
  const customer = await Customer.findById(job.customerId).lean<any>();
  const tz = await jobTimezone(job);
  const schedule = await Schedule.findOne({ jobId: job._id }).lean();
  const address = formatAddress({
    line1: job.deliveryAddress?.line1 || customer?.addressLine,
    line2: job.deliveryAddress?.line2 || customer?.addressLine2,
    city: job.deliveryAddress?.city || customer?.city,
    state: job.deliveryAddress?.state || customer?.state,
    zip: job.deliveryAddress?.zip || customer?.zip,
  });
  const driverId = job.driverId || schedule?.driverId;
  const driver = driverId ? await User.findById(driverId).select('name phone').lean<any>() : null;
  const totals = jobTotals(job);
  const name = String(customer?.name || 'there').trim();

  const ctx: CustomerEmailContext = {
    firstName: name.split(/\s+/)[0] || 'there',
    jobNumber: job.jobNumber,
    status: job.status,
    productName: productLabelFromJob({
      boxTypeCode: job.boxTypeCode,
      boxColorRal: job.boxColorRal,
      doorColorRal: job.doorColorRal,
      paintType: job.paintType,
    }),
    ...totals,
    taxRate: job.taxRate || 0,
    paymentStatus: job.paymentStatus,
    address: address || 'Address on file',
    timezoneLabel: timezoneLabel(tz),
    windowLabel: schedule ? formatWindow(schedule.startAt, schedule.endAt, tz) : undefined,
    slotLabels: (job.proposedSlots || []).map((s) => formatWindow(s.startAt, s.endAt, tz)),
    paymentUrl: opts.paymentUrl || job.stripePaymentLinkUrl || undefined,
    driverName: driver?.name,
    driverPhone: driver?.phone ? formatUsPhoneDisplay(driver.phone) : undefined,
    carrier: job.carrier,
    trackingNumber: job.trackingNumber,
    reason: opts.reason,
    deliveredAtLabel: job.deliveredAt ? formatDateTime(job.deliveredAt, tz) : undefined,
    signedByName: job.legalAcceptance?.signedByName,
    signedAtLabel: job.legalAcceptance?.signedAt
      ? formatDateTime(job.legalAcceptance.signedAt, tz)
      : undefined,
    boxSerial: job.deviceSerial,
  };

  if (opts.withScheduleLink) ctx.scheduleUrl = await issuePublicLink(job._id, 'schedule');
  if (opts.withSignLink) ctx.signUrl = await issuePublicLink(job._id, 'signature');

  return { ctx, to: String(customer?.email || '').trim(), schedule, address };
}

type SendOpts = {
  /** Send even if this event was already sent for the job */
  allowRepeat?: boolean;
  paymentUrl?: string;
  reason?: string;
  triggeredBy?: string | null;
};

/** Events that need a fresh customer link */
const SCHEDULE_LINK_EVENTS: CustomerEmailEvent[] = [
  'box_ready_pick_time',
  'delivery_scheduled',
  'delivery_failed',
];
const SIGN_LINK_EVENTS: CustomerEmailEvent[] = ['delivered_sign', 'signature_reminder'];
/** Events that can legitimately happen more than once per job */
const REPEATABLE_EVENTS: CustomerEmailEvent[] = [
  'box_ready_pick_time',
  'delivery_scheduled',
  'delivery_failed',
  'signature_reminder',
  'payment_link',
  'out_for_delivery',
];

/**
 * Send a customer email for a job event. Never throws — failures are logged
 * to EmailLog so a broken SMTP setup cannot block the ops workflow.
 */
export async function sendCustomerEmail(
  event: CustomerEmailEvent,
  jobOrId: IJob | string,
  opts: SendOpts = {}
): Promise<{ status: string }> {
  try {
    const job = typeof jobOrId === 'string' ? await Job.findById(jobOrId) : jobOrId;
    if (!job) return { status: 'skipped' };

    const settings = await getEmailSettings();
    const allowRepeat = opts.allowRepeat ?? REPEATABLE_EVENTS.includes(event);
    if (!allowRepeat) {
      const already = await EmailLog.exists({ jobId: job._id, dedupeKey: event, status: 'sent' });
      if (already) return { status: 'duplicate' };
    }

    const { ctx, to, schedule, address } = await buildEmailContext(job, {
      withScheduleLink: SCHEDULE_LINK_EVENTS.includes(event),
      withSignLink: SIGN_LINK_EVENTS.includes(event),
      paymentUrl: opts.paymentUrl,
      reason: opts.reason,
    });
    const rendered = renderCustomerEmail(event, ctx);
    const base = {
      jobId: job._id,
      event,
      to: to || '(no email)',
      subject: rendered.subject,
      dedupeKey: event,
      triggeredBy: opts.triggeredBy || null,
    };

    if (settings.disabledEvents.includes(event)) {
      await EmailLog.create({ ...base, status: 'disabled' });
      return { status: 'disabled' };
    }
    if (!to) {
      await EmailLog.create({ ...base, status: 'skipped', error: 'Customer has no email' });
      return { status: 'skipped' };
    }

    const attachments: Array<{ filename: string; content: string | Buffer; contentType?: string }> =
      [];
    if (event === 'delivery_scheduled' && schedule) {
      attachments.push({
        filename: 'delivery.ics',
        content: deliveryIcs({
          uid: `${job._id}-${new Date(schedule.startAt).getTime()}`,
          start: new Date(schedule.startAt),
          end: new Date(schedule.endAt),
          jobNumber: job.jobNumber,
          address,
        }),
        contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
      });
    }
    if (event === 'completed' && job.legalAcceptance?.signedAt) {
      const customer = await Customer.findById(job.customerId).select('name').lean();
      const tz = await jobTimezone(job);
      const pdf = await renderDeliveryReceiptPdf({
        jobNumber: job.jobNumber,
        customerName: customer?.name || ctx.firstName,
        address,
        productName: ctx.productName,
        boxSerial: job.deviceSerial,
        tabletSerial: job.inventorySerial,
        deliveredAtLabel: ctx.deliveredAtLabel,
        signedByName: job.legalAcceptance.signedByName || customer?.name || 'Customer',
        signedAtLabel: formatDateTime(job.legalAcceptance.signedAt, tz),
        ip: job.legalAcceptance.ip,
        signatureDataUrl: job.legalAcceptance.signatureDataUrl,
        acknowledgement: DELIVERY_ACKNOWLEDGEMENT,
      });
      attachments.push({
        filename: `Delivery-Receipt-${job.jobNumber}.pdf`,
        content: pdf,
        contentType: 'application/pdf',
      });
    }

    const result = await sendEmail({
      to,
      bcc: settings.bcc || undefined,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      attachments,
    });
    await EmailLog.create({
      ...base,
      status: result.sent ? 'sent' : 'skipped',
      messageId: result.messageId,
      error: result.sent ? undefined : 'SMTP not configured',
    });
    return { status: result.sent ? 'sent' : 'skipped' };
  } catch (err: any) {
    logger.error('Customer email failed', { event, error: err?.message });
    try {
      const jobId = typeof jobOrId === 'string' ? jobOrId : jobOrId?._id;
      await EmailLog.create({
        jobId,
        event,
        to: '(unknown)',
        subject: event,
        status: 'failed',
        error: String(err?.message || err),
        dedupeKey: `${event}:failed`,
      });
    } catch {
      // ignore logging failure
    }
    return { status: 'failed' };
  }
}

/** Which customer email (if any) a status change triggers. */
export function emailEventForStatus(
  from: JobStatus | null,
  to: JobStatus
): CustomerEmailEvent | null {
  switch (to) {
    case 'order_received':
      return 'order_received';
    case 'order_confirmed':
      return 'order_confirmed';
    case 'box_mechanical':
      return from === 'order_confirmed' ? 'box_prep_started' : null;
    case 'box_hardware':
      return from === 'box_mechanical' ? 'mechanical_complete' : null;
    case 'box_software':
      return from === 'box_hardware' ? 'hardware_complete' : null;
    case 'delivery_scheduled':
      return 'delivery_scheduled';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
      return 'delivered_sign';
    case 'completed':
      return 'completed';
    // box_ready: sent when staff proposes slots (needs the slots in the email)
    default:
      return null;
  }
}

/** Single hook for every job status change — fires the matching customer email. */
export async function onJobStatusChanged(
  job: IJob,
  from: JobStatus | null,
  to: JobStatus,
  triggeredBy?: string | null
) {
  const event = emailEventForStatus(from, to);
  if (!event) return;
  await sendCustomerEmail(event, job, { triggeredBy });
}

/** Human label for logs / UI */
export function stageLabel(status: JobStatus) {
  return STAGE_META[status]?.label || status;
}

/** Send signature reminders for jobs delivered ≥ 48h ago without a signature. */
export async function sendDueSignatureReminders(): Promise<number> {
  const hours = Number(process.env.SIGNATURE_REMINDER_HOURS || 48);
  const cutoff = new Date(Date.now() - hours * 3600 * 1000);
  const jobs = await Job.find({
    status: 'delivered',
    'legalAcceptance.accepted': { $ne: true },
    signatureRequestedAt: { $lte: cutoff },
    $or: [{ signatureReminderSentAt: null }, { signatureReminderSentAt: { $exists: false } }],
  }).limit(100);
  for (const job of jobs) {
    await sendCustomerEmail('signature_reminder', job);
    job.signatureReminderSentAt = new Date();
    await job.save();
  }
  return jobs.length;
}
