import Stripe from 'stripe';
import { formatUsd } from '@dropv-ops/shared';
import { sendCustomerEmail } from '../Email/email.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';
import { Customer } from '../Customers/customer.model';
import { writeAudit } from '../Audit/audit.service';
import { Job, type IJob } from '../Jobs/job.model';
import { handoffAfterPayment } from '../Jobs/jobHandoff.service';

function stripeClient(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) {
    throw new HttpException(
      503,
      'stripe_not_configured',
      'Stripe is not configured (STRIPE_SECRET_KEY)'
    );
  }
  return new Stripe(key);
}

export function stripePaymentIntentId(session: Stripe.Checkout.Session): string {
  const intent = session.payment_intent;
  if (!intent) return '';
  return typeof intent === 'string' ? intent : intent.id;
}

export function isStripeCheckoutPaid(session: Stripe.Checkout.Session): boolean {
  return (
    session.payment_status === 'paid' ||
    (session.status === 'complete' && session.payment_status !== 'unpaid')
  );
}

function chargeReceiptUrl(session: Stripe.Checkout.Session): string | undefined {
  const intent = session.payment_intent;
  if (!intent || typeof intent === 'string') return undefined;
  const charge = intent.latest_charge;
  if (!charge || typeof charge === 'string') return undefined;
  return charge.receipt_url || undefined;
}

/** Hosted Stripe invoice URL, then PDF, then the payment receipt. */
export function stripeInvoiceUrl(session: Stripe.Checkout.Session): string | undefined {
  const invoice = session.invoice;
  if (invoice && typeof invoice !== 'string') {
    return invoice.hosted_invoice_url || invoice.invoice_pdf || chargeReceiptUrl(session);
  }
  return chargeReceiptUrl(session);
}

export type StripeInvoiceDetails = {
  sessionId: string;
  paid: boolean;
  invoiceUrl?: string;
  invoicePdf?: string;
  receiptUrl?: string;
};

export async function getStripeInvoiceDetails(
  session: Stripe.Checkout.Session
): Promise<StripeInvoiceDetails> {
  const receiptUrl = chargeReceiptUrl(session);
  let invoice =
    session.invoice && typeof session.invoice !== 'string' ? session.invoice : undefined;
  const invoiceId = typeof session.invoice === 'string' ? session.invoice.trim() : '';
  if (!invoice && invoiceId) {
    try {
      invoice = await stripeClient().invoices.retrieve(invoiceId);
    } catch (err) {
      logger.warn('Could not retrieve Stripe invoice', {
        invoiceId,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const invoiceUrl = invoice?.hosted_invoice_url || undefined;
  const invoicePdf = invoice?.invoice_pdf || undefined;
  return {
    sessionId: session.id,
    paid: isStripeCheckoutPaid(session),
    invoiceUrl: invoiceUrl || invoicePdf || receiptUrl,
    invoicePdf,
    receiptUrl,
  };
}

export async function getStripeInvoiceUrl(
  session: Stripe.Checkout.Session
): Promise<string | undefined> {
  const details = await getStripeInvoiceDetails(session);
  return details.invoiceUrl;
}

export async function getStripeCheckoutSession(
  sessionIdRaw: string
): Promise<Stripe.Checkout.Session> {
  const sessionId = String(sessionIdRaw || '').trim();
  if (!sessionId) {
    throw new HttpException(400, 'missing_session', 'Checkout session id is required');
  }
  try {
    return await stripeClient().checkout.sessions.retrieve(sessionId, {
      expand: ['line_items', 'invoice', 'payment_intent.latest_charge'],
    });
  } catch (err: any) {
    if (err?.statusCode === 404 || err?.code === 'resource_missing') {
      throw new HttpException(400, 'invalid_session', 'Stripe checkout session was not found');
    }
    throw err;
  }
}

export async function createStripeCheckoutSession(opts: {
  lineItems: Stripe.Checkout.SessionCreateParams.LineItem[];
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
  metadata?: Record<string, string>;
}): Promise<Stripe.Checkout.Session> {
  if (!opts.lineItems.length) {
    throw new HttpException(400, 'empty_cart', 'At least one checkout line item is required');
  }

  const session = await stripeClient().checkout.sessions.create({
    mode: 'payment',
    customer_email: opts.customerEmail || undefined,
    line_items: opts.lineItems,
    metadata: opts.metadata,
    invoice_creation: { enabled: false },
    success_url: opts.successUrl,
    cancel_url: opts.cancelUrl,
  });

  if (!session.id) {
    throw new HttpException(502, 'stripe_error', 'Stripe did not return a checkout session');
  }
  return session;
}

async function findJobsForStripeSession(session: Stripe.Checkout.Session): Promise<IJob[]> {
  const seen = new Set<string>();
  const jobs: IJob[] = [];
  const add = (job: IJob | null | undefined) => {
    if (!job) return;
    const id = job._id.toString();
    if (seen.has(id)) return;
    seen.add(id);
    jobs.push(job);
  };
  const jobId = session.metadata?.jobId;
  if (jobId) add(await Job.findById(jobId));
  if (session.id) {
    for (const job of await Job.find({ stripeCheckoutSessionId: session.id }).sort({ createdAt: 1 })) {
      add(job);
    }
  }
  const paymentRef = stripePaymentIntentId(session);
  if (paymentRef) {
    for (const job of await Job.find({ stripePaymentIntentId: paymentRef }).sort({ createdAt: 1 })) {
      add(job);
    }
  }
  return jobs;
}

function webOrigin(): string {
  let raw =
    process.env.OPS_WEB_URL?.trim() ||
    process.env.CORS_ORIGIN?.split(',')[0]?.trim() ||
    'http://localhost:5173';
  raw = raw.replace(/\/$/, '');
  // Tolerate OPS_WEB_URL mistakenly set to the success page path
  raw = raw.replace(/\/success-payment$/i, '');
  return raw;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function paymentBreakdown(job: IJob): {
  total: number;
  deposit: number;
  pending: number;
  chargeAmount: number;
  isDepositBalance: boolean;
} {
  const total = Number(job.orderTotal ?? job.amount) || 0;
  const deposit =
    job.paymentType === 'deposit' && job.depositAmount != null
      ? Number(job.depositAmount) || 0
      : 0;
  const pending = deposit > 0 ? Math.max(0, roundMoney(total - deposit)) : total;
  const isDepositBalance = job.paymentType === 'deposit' && deposit > 0 && pending > 0;
  return {
    total,
    deposit,
    pending,
    chargeAmount: isDepositBalance ? pending : total,
    isDepositBalance,
  };
}

function unpaidStatuses(status?: string): boolean {
  return status !== 'paid';
}

/**
 * Create a Stripe Checkout Session for an unpaid job and email the link.
 */
export async function sendJobPaymentLink(
  jobId: string,
  opts?: { req?: any; forceNew?: boolean }
): Promise<{
  job: IJob;
  url: string;
  emailed: boolean;
  to?: string;
  amount: number;
}> {
  const job = await Job.findById(jobId);
  if (!job) throw new HttpException(404, 'not_found', 'Job not found');
  if (!unpaidStatuses(job.paymentStatus)) {
    throw new HttpException(400, 'already_paid', 'Job is already paid');
  }

  const { chargeAmount: amount, isDepositBalance, deposit, pending, total } =
    paymentBreakdown(job);
  if (!(amount > 0)) {
    throw new HttpException(400, 'invalid_amount', 'Job amount must be greater than zero');
  }

  const customer = await Customer.findById(job.customerId).select('name email');
  const to = String(customer?.email || '').trim().toLowerCase();
  if (!to) {
    throw new HttpException(
      400,
      'customer_email_missing',
      'Customer has no email — add an email before sending a payment link'
    );
  }

  const stripe = stripeClient();
  const amountCents = Math.round(amount * 100);
  const currency = (process.env.STRIPE_CURRENCY || 'usd').toLowerCase();
  const origin = webOrigin().replace(/\/$/, '');

  // Reuse an open session URL unless ops forces a new one or the amount changed
  if (!opts?.forceNew && job.stripePaymentLinkUrl && job.stripeCheckoutSessionId) {
    try {
      const existing = await stripe.checkout.sessions.retrieve(job.stripeCheckoutSessionId);
      const existingAmount = existing.amount_total != null ? existing.amount_total / 100 : null;
      const amountMatches =
        existingAmount == null || Math.abs(existingAmount - amount) < 0.015;
      if (existing.status === 'open' && existing.url && amountMatches) {
        const mail = await emailPaymentLink(job, existing.url);
        job.stripePaymentLinkSentAt = new Date();
        await job.save();
        await writeAudit({
          req: opts?.req,
          action: 'payment_link_sent',
          resource: 'jobs',
          resourceId: job._id.toString(),
          after: {
            url: existing.url,
            emailed: mail.sent,
            to,
            reusedSession: true,
            amount,
            pending,
            deposit,
          },
        });
        return { job, url: existing.url, emailed: mail.sent, to, amount };
      }
    } catch (err) {
      logger.warn('Could not reuse Stripe session — creating a new one', {
        jobId,
        err: (err as Error)?.message,
      });
    }
  }

  const productName = isDepositBalance
    ? `dropV Box order — ${job.jobNumber} (remaining balance)`
    : `dropV Box order — ${job.jobNumber}`;
  const productDescription = [
    job.boxTypeCode
      ? `${job.boxTypeCode} · ${job.boxColorRal || ''} / ${job.doorColorRal || ''}`.trim()
      : '',
    isDepositBalance
      ? `Remaining after ${formatUsd(deposit)} deposit (total ${formatUsd(total)})`
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const session = await stripe.checkout.sessions.create({
    mode: 'payment',
    customer_email: to,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency,
          unit_amount: amountCents,
          product_data: {
            name: productName,
            description: productDescription || undefined,
          },
        },
      },
    ],
    metadata: {
      jobId: job._id.toString(),
      jobNumber: job.jobNumber,
      paymentType: job.paymentType || '',
      chargeKind: isDepositBalance ? 'pending' : 'full',
      totalAmount: String(total),
      depositAmount: String(deposit),
      pendingAmount: String(pending),
    },
    success_url: `${origin}/success-payment?status=success&job=${encodeURIComponent(job.jobNumber)}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/success-payment?status=cancelled&job=${encodeURIComponent(job.jobNumber)}`,
  });

  if (!session.url) {
    throw new HttpException(502, 'stripe_error', 'Stripe did not return a checkout URL');
  }

  job.stripeCheckoutSessionId = session.id;
  job.stripePaymentLinkUrl = session.url;
  job.stripePaymentLinkSentAt = new Date();
  await job.save();

  const mail = await emailPaymentLink(job, session.url);

  await writeAudit({
    req: opts?.req,
    action: 'payment_link_sent',
    resource: 'jobs',
    resourceId: job._id.toString(),
    after: {
      stripeCheckoutSessionId: session.id,
      url: session.url,
      emailed: mail.sent,
      to,
      amount,
      pending,
      deposit,
    },
  });

  logger.info('Payment link created', {
    jobNumber: job.jobNumber,
    sessionId: session.id,
    emailed: mail.sent,
    to,
    amount,
  });

  return { job, url: session.url, emailed: mail.sent, to, amount };
}

async function emailPaymentLink(job: IJob, url: string) {
  const result = await sendCustomerEmail('payment_link', job, { paymentUrl: url, allowRepeat: true });
  return { sent: result.status === 'sent' };
}

export async function applyStripePaid(
  job: IJob,
  session: Stripe.Checkout.Session,
  source: 'webhook' | 'sync'
): Promise<IJob> {
  if (job.paymentStatus === 'paid') return job;

  const prev = job.paymentStatus;
  const sessionCharged = session.amount_total != null ? roundMoney(session.amount_total / 100) : 0;
  const jobShare = Number(job.stripeAmount);
  const chargedAmount =
    Number.isFinite(jobShare) &&
    jobShare > 0 &&
    Boolean(session.id) &&
    job.stripeCheckoutSessionId === session.id
      ? jobShare
      : sessionCharged;
  const total = Number(job.amount) || 0;
  const deposit = Number(job.depositAmount) || 0;
  const remaining = Math.max(0, roundMoney(total - deposit));
  const coversFull =
    total <= 0 ||
    chargedAmount + 0.015 >= total ||
    (deposit > 0 && Math.abs(chargedAmount - remaining) <= 0.02) ||
    (job.paymentStatus === 'partial' && deposit + chargedAmount + 0.015 >= total);
  const nextStatus = coversFull ? 'paid' : job.paymentType === 'deposit' ? 'partial' : 'paid';
  const paymentRef = stripePaymentIntentId(session);

  if (job.paymentStatus === nextStatus) {
    if (paymentRef && !job.stripePaymentIntentId) job.stripePaymentIntentId = paymentRef;
    if (session.id) job.stripeCheckoutSessionId = session.id;
    await job.save();
    await handoffAfterPayment(job);
    return job;
  }

  job.paymentStatus = nextStatus;
  job.stripeCheckoutSessionId = session.id;
  if (session.url) job.stripePaymentLinkUrl = session.url;
  if (paymentRef) job.stripePaymentIntentId = paymentRef;
  await job.save();
  await handoffAfterPayment(job);
  await writeAudit({
    action: 'stripe_payment',
    resource: 'jobs',
    resourceId: job._id.toString(),
    after: {
      paymentStatus: nextStatus,
      previousPaymentStatus: prev,
      stripeCheckoutSessionId: session.id,
      status: job.status,
      source,
    },
  });
  logger.info('Stripe payment marked job paid', {
    jobNumber: job.jobNumber,
    sessionId: session.id,
    paymentStatus: nextStatus,
    source,
  });
  return job;
}

/**
 * Pull Checkout Session from Stripe and mark paid if complete.
 * Used when webhooks are misconfigured / unreachable (common on localhost).
 */
export async function syncStripeCheckoutForJob(
  jobId: string,
  sessionIdHint?: string
): Promise<{ updated: boolean; job: IJob; paymentStatus: string }> {
  const job = await Job.findById(jobId);
  if (!job) throw new HttpException(404, 'not_found', 'Job not found');
  if (job.paymentStatus === 'paid') {
    return { updated: false, job, paymentStatus: job.paymentStatus };
  }

  const sessionId = (sessionIdHint || job.stripeCheckoutSessionId || '').trim();
  if (!sessionId) {
    return { updated: false, job, paymentStatus: job.paymentStatus || 'pending' };
  }

  const session = await getStripeCheckoutSession(sessionId);
  const paid = isStripeCheckoutPaid(session);

  if (!paid) {
    logger.info('Stripe session not paid yet', {
      jobNumber: job.jobNumber,
      sessionId,
      payment_status: session.payment_status,
      status: session.status,
    });
    return { updated: false, job, paymentStatus: job.paymentStatus || 'pending' };
  }

  // Ensure this session belongs to this job when metadata is present
  const metaJobId = session.metadata?.jobId;
  if (metaJobId && metaJobId !== job._id.toString()) {
    throw new HttpException(400, 'session_mismatch', 'Stripe session does not belong to this job');
  }

  const updated = await applyStripePaid(job, session, 'sync');
  return { updated: true, job: updated, paymentStatus: updated.paymentStatus };
}

/**
 * Public confirm after Checkout redirect — session id proves payment via Stripe API.
 * Used by /success-payment when the customer is not logged into Ops.
 */
export async function confirmStripeCheckoutBySession(sessionIdRaw: string): Promise<{
  updated: boolean;
  paid: boolean;
  jobNumber?: string;
  paymentStatus: string;
}> {
  const sessionId = String(sessionIdRaw || '').trim();
  if (!sessionId) {
    throw new HttpException(400, 'missing_session', 'Checkout session id is required');
  }

  const session = await getStripeCheckoutSession(sessionId);
  const paid = isStripeCheckoutPaid(session);
  let jobs = await findJobsForStripeSession(session);
  if (!jobs.length && paid) {
    const { fulfillWebsiteCheckout } = await import('../Website/website.checkout.service');
    const created = (await fulfillWebsiteCheckout(session)) || null;
    jobs = created ? await findJobsForStripeSession(session) : [];
    if (created && !jobs.length) jobs = [created];
  }
  const job = jobs[0] || null;

  if (!job) {
    return {
      updated: false,
      paid,
      paymentStatus: paid ? 'paid' : 'pending',
      jobNumber: session.metadata?.jobNumber,
    };
  }

  if (!paid) {
    return {
      updated: false,
      paid: false,
      jobNumber: job.jobNumber,
      paymentStatus: job.paymentStatus || 'pending',
    };
  }

  if (job.paymentStatus === 'paid' && jobs.every((row) => row.paymentStatus === 'paid')) {
    return {
      updated: false,
      paid: true,
      jobNumber: job.jobNumber,
      paymentStatus: 'paid',
    };
  }

  let updated = job;
  for (const row of jobs) {
    updated = await applyStripePaid(row, session, 'sync');
  }
  return {
    updated: true,
    paid: true,
    jobNumber: updated.jobNumber,
    paymentStatus: updated.paymentStatus,
  };
}

/** Stripe webhook: checkout.session.completed → create website Job Order if needed, then mark paid */
export async function handleStripeWebhookEvent(
  rawBody: Buffer,
  signature: string | undefined
): Promise<{ received: true; jobId?: string }> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret) {
    throw new HttpException(
      503,
      'stripe_webhook_not_configured',
      'STRIPE_WEBHOOK_SECRET is not set'
    );
  }
  if (!signature) {
    throw new HttpException(400, 'missing_signature', 'Missing Stripe-Signature header');
  }

  const stripe = stripeClient();
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  } catch (err: any) {
    logger.warn('Stripe webhook signature failed', { message: err?.message });
    throw new HttpException(400, 'invalid_signature', err?.message || 'Invalid Stripe signature');
  }

  logger.info('Stripe webhook received', { type: event.type, id: event.id });

  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    console.log('checkout.session.completed');
    console.log(
      JSON.stringify({ type: event.type, id: event.id, data: { object: session } }, null, 2)
    );
    let jobs = await findJobsForStripeSession(session);
    if (!jobs.length) {
      const { fulfillWebsiteCheckout } = await import('../Website/website.checkout.service');
      const created = (await fulfillWebsiteCheckout(session)) || null;
      jobs = created ? await findJobsForStripeSession(session) : [];
      if (created && !jobs.length) jobs = [created];
    }
    if (!jobs.length) {
      logger.warn('Stripe payment completed but no matching job', {
        sessionId: session.id,
        jobId: session.metadata?.jobId,
        paymentIntent: stripePaymentIntentId(session),
      });
      return { received: true };
    }

    for (const job of jobs) {
      await applyStripePaid(job, session, 'webhook');
    }
    return { received: true, jobId: jobs[0]._id.toString() };
  }

  return { received: true };
}
