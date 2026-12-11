import crypto from 'crypto';
import type { PaymentType } from '@dropv-ops/shared';
import { findUsState, roundMoney, salesTaxAmount } from '@dropv-ops/shared';
import type Stripe from 'stripe';
import type { Request, Response } from 'express';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';
import { getAllowedOrigins } from '../../config/security';
import { writeAudit } from '../Audit/audit.service';
import { createStripeCheckoutSession, getStripeCheckoutSession, isStripeCheckoutPaid } from '../Integrations/stripePayment.service';
import { Job, type IJob } from '../Jobs/job.model';
import { taxRateForState } from '../Tax/salesTax';
import { WebsiteCart } from './website.cart.model';
import { getOrCreateWebsiteSession } from './website.session';
import { createWebsiteOrder, type CheckoutSettlement } from './website.order.service';
import { invoiceFromJobs } from './website.invoice.service';
import { WebsitePendingCheckout, type IWebsitePendingCheckout } from './website.checkout.model';
import { findWebsitePromo, normalizePromoCode, promoCartProducts, requireWebsitePromo } from './website.promo';
import type { CreateWebsiteCheckoutInput, CreateWebsiteOrderInput } from './website.order.validator';

const PENDING_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const PAYMENT_WATCH_MS = 2 * 60 * 60 * 1000;
const PAYMENT_POLL_MS = 4000;
const watchingSessions = new Set<string>();
const fulfillingSessions = new Map<string, Promise<IJob | null>>();
function websiteOrigin(): string {
  return (
    process.env.WEBSITE_URL?.trim() ||
    process.env.WEBSITE_ORIGIN?.trim() ||
    'https://dropv.com'
  ).replace(/\/$/, '');
}

function withSessionId(url: string) {
  if (url.includes('{CHECKOUT_SESSION_ID}')) return url;
  return url.includes('?')
    ? `${url}&session_id={CHECKOUT_SESSION_ID}`
    : `${url}?session_id={CHECKOUT_SESSION_ID}`;
}

function assertAllowedRedirect(raw: string, label: string): string {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new HttpException(400, 'invalid_url', `Invalid ${label}`);
  }
  const origin = `${parsed.protocol}//${parsed.host}`;
  const allowed = new Set(
    [...getAllowedOrigins(), websiteOrigin()].map((value) => value.replace(/\/$/, ''))
  );
  if (!allowed.has(origin) && !allowed.has('*')) {
    throw new HttpException(400, 'invalid_url', `${label} origin is not allowed`);
  }
  return parsed.toString();
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function watchPendingWebsitePayment(sessionIdRaw: string) {
  const sessionId = String(sessionIdRaw || '').trim();
  if (!sessionId.startsWith('cs_') || watchingSessions.has(sessionId)) return;
  watchingSessions.add(sessionId);
  void (async () => {
    const deadline = Date.now() + PAYMENT_WATCH_MS;
    logger.info('Watching Stripe session for website order payment', { sessionId });
    try {
      while (Date.now() < deadline) {
        try {
          const session = await getStripeCheckoutSession(sessionId);
          if (session.status === 'expired') {
            logger.info('Stripe checkout expired before website order was created', { sessionId });
            return;
          }
          if (isStripeCheckoutPaid(session)) {
            const job = await fulfillWebsiteCheckout(session);
            if (job) {
              logger.info('Website jobs created after Stripe payment confirmation', {
                sessionId,
                jobNumber: job.jobNumber,
              });
            }
            return;
          }
        } catch (err) {
          logger.warn('Stripe payment watch poll failed', {
            sessionId,
            message: err instanceof Error ? err.message : String(err),
          });
        }
        await delay(PAYMENT_POLL_MS);
      }
      logger.warn('Stopped watching Stripe session before payment was confirmed', { sessionId });
    } finally {
      watchingSessions.delete(sessionId);
    }
  })();
}

export async function resumePendingWebsitePaymentWatchers() {
  const pending = await WebsitePendingCheckout.find({
    status: 'pending',
    createdAt: { $gte: new Date(Date.now() - PAYMENT_WATCH_MS) },
  }).select('sessionId');
  for (const row of pending) {
    watchPendingWebsitePayment(row.sessionId);
  }
  if (pending.length) {
    logger.info('Resumed Stripe payment watchers for pending website orders', {
      count: pending.length,
    });
  }
}

function stripeAddress(session: Stripe.Checkout.Session) {
  return session.collected_information?.shipping_details?.address || session.customer_details?.address;
}

function customFieldValue(session: Stripe.Checkout.Session, key: string): string {
  const field = session.custom_fields?.find((row) => row.key === key);
  return String(field?.text?.value || field?.numeric?.value || field?.dropdown?.value || '').trim();
}

function pendingString(value: unknown): string {
  return String(value || '').trim();
}

/** Map a Stripe Checkout Session (US shipping address) onto Ops customer fields. */
export function customerFromStripe(
  session: Stripe.Checkout.Session,
  pending?: Record<string, unknown> | null
) {
  const details = session.customer_details;
  const addr = stripeAddress(session);
  const pendingCustomer = pending && typeof pending === 'object' ? pending : {};
  const street = [addr?.line1, addr?.line2].map((part) => String(part || '').trim()).filter(Boolean);
  const addressLine = pendingString(
    pendingCustomer.addressLine || pendingCustomer.address || addr?.line1 || street.join(', ')
  );
  const city = pendingString(pendingCustomer.city) || addr?.city || undefined;
  const rawState = pendingString(pendingCustomer.state) || addr?.state || '';
  const state = findUsState(rawState)?.code || rawState.toUpperCase() || undefined;
  const zip = pendingString(pendingCustomer.zip) || addr?.postal_code || undefined;
  const addressLine2 =
    pendingString(pendingCustomer.addressLine2) || customFieldValue(session, 'unit') || undefined;
  const name = pendingString(
    pendingCustomer.name ||
      [pendingCustomer.firstName, pendingCustomer.lastName].filter(Boolean).join(' ') ||
      details?.name ||
      session.collected_information?.shipping_details?.name ||
      session.collected_information?.individual_name
  );
  const mapsUrl = pendingString(pendingCustomer.mapsUrl);
  const pendingPin = pendingCustomer.mapsPin as { lat?: number; lng?: number; url?: string } | undefined;

  return {
    name: name || 'Website customer',
    firstName: pendingString(pendingCustomer.firstName) || undefined,
    lastName: pendingString(pendingCustomer.lastName) || undefined,
    email: pendingString(pendingCustomer.email || details?.email || session.customer_email),
    phone: pendingString(pendingCustomer.phone || details?.phone),
    companyName: pendingString(pendingCustomer.companyName) || undefined,
    addressLine2: addressLine2 || (pendingCustomer.addressLine ? undefined : addr?.line2 || undefined),
    city,
    state,
    zip,
    addressLine,
    mapsUrl: mapsUrl || undefined,
    mapsPin:
      pendingPin?.url || pendingPin?.lat != null
        ? pendingPin
        : mapsUrl
          ? { url: mapsUrl }
          : undefined,
  };
}

function checkoutItemsFrom(
  rows: CreateWebsiteCheckoutInput['items'] | unknown[] | undefined
): NonNullable<CreateWebsiteCheckoutInput['items']> {
  return (Array.isArray(rows) ? rows : []).filter(
    (row): row is NonNullable<CreateWebsiteCheckoutInput['items']>[number] => {
      if (!row || typeof row !== 'object') return false;
      const item = row as { slug?: string; id?: string; type?: string; kind?: string };
      return Boolean(
        String(item.slug || '').trim() ||
          String(item.id || '').trim() ||
          String(item.type || item.kind || '').trim()
      );
    }
  );
}

async function cartItemsForSession(cartSessionId?: string) {
  if (!cartSessionId) return [];
  const cart = await WebsiteCart.findOne({ sessionId: cartSessionId });
  return (cart?.items || []).map((row) => ({
    kind: row.kind,
    slug: row.slug,
    qty: row.qty || 1,
  }));
}

export async function createWebsiteCheckout(
  body: CreateWebsiteCheckoutInput,
  req?: Request,
  res?: Response
): Promise<{
  sessionId: string;
  url: string | null;
  amount: number;
  shipmentFee?: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  paymentType: PaymentType;
}> {
  const promo = body.promoCode ? await requireWebsitePromo(body.promoCode, promoCartProducts(body)) : null;
  const amount = roundMoney(Number(body.amount) || 0);
  const shipmentFee = Number(body.shipmentFee) > 0 ? roundMoney(Number(body.shipmentFee)) : undefined;
  if (!(amount > 0)) {
    throw new HttpException(400, 'invalid_amount', 'amount must be greater than zero');
  }

  const paymentType: PaymentType = body.paymentType || 'full';
  const customerEmail = (
    body.customerEmail ||
    body.email ||
    body.customer?.email ||
    ''
  )
    .trim()
    .toLowerCase() || undefined;
  const currency = (body.currency || process.env.STRIPE_CURRENCY || 'usd').toLowerCase();
  const origin = websiteOrigin();
  const successUrl = withSessionId(
    body.successUrl
      ? assertAllowedRedirect(body.successUrl, 'successUrl')
      : `${origin}/success-payment?status=success`
  );
  const cancelUrl = body.cancelUrl
    ? assertAllowedRedirect(body.cancelUrl, 'cancelUrl')
    : `${origin}/success-payment?status=cancelled`;

  const cartSessionId = req && res ? getOrCreateWebsiteSession(req, res) : undefined;
  const items = checkoutItemsFrom(body.items).length
    ? checkoutItemsFrom(body.items)
    : checkoutItemsFrom(await cartItemsForSession(cartSessionId));
  const products = Array.isArray(body.products) && body.products.length ? body.products : undefined;
  const primary =
    items.find((row) => (row.kind || row.type || 'product') === 'product') ||
    products?.[0] ||
    items[0];
  const productName =
    body.name?.trim() ||
    (products && products.length > 1
      ? `dropV order (${products.length} products)`
      : primary?.name || primary?.slug || 'dropV order');

  // US sales tax: rate from the admin table for the delivery state; shipping is not taxed.
  const taxState = findUsState(body.customer?.state)?.code;
  const taxRate = taxState ? await taxRateForState(taxState) : 0;
  const taxAmount = salesTaxAmount(Math.max(0, amount - (shipmentFee || 0)), taxRate);
  const total = roundMoney(amount + taxAmount);
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [
    {
      quantity: 1,
      price_data: {
        currency,
        unit_amount: Math.round(amount * 100),
        product_data: { name: productName },
      },
    },
  ];
  if (taxAmount > 0) {
    lineItems.push({
      quantity: 1,
      price_data: {
        currency,
        unit_amount: Math.round(taxAmount * 100),
        product_data: { name: `Sales tax (${taxState} ${taxRate}%)` },
      },
    });
  }

  const session = await createStripeCheckoutSession({
    lineItems,
    customerEmail,
    successUrl,
    cancelUrl,
    metadata: {
      source: 'website',
      paymentType,
      amount: String(amount),
      taxRate: String(taxRate),
      taxAmount: String(taxAmount),
      productSlug: primary?.slug || '',
      promoCode: promo?.code || '',
      accessType: body.accessType || primary?.accessType || '',
      paintType: body.paintType || '',
      customColor: body.customColor ? 'true' : '',
      installationType: body.installationType || primary?.installationType || '',
    },
  });

  await WebsitePendingCheckout.findOneAndUpdate(
    { sessionId: session.id },
    {
      sessionId: session.id,
      provider: 'stripe',
      amount,
      shipmentFee,
      currency,
      paymentType,
      name: productName,
      customerEmail,
      customer: body.customer || undefined,
      items,
      products,
      notes: body.notes,
      promoCode: promo?.code,
      installationType: body.installationType || primary?.installationType,
      civilWork: body.civilWork,
      configuration: body.configuration,
      cartSessionId,
      status: 'pending',
      expiresAt: new Date(Date.now() + PENDING_TTL_MS),
    },
    { upsert: true, new: true }
  );

  return {
    sessionId: session.id,
    url: session.url || null,
    amount,
    shipmentFee,
    taxRate,
    taxAmount,
    total,
    paymentType,
  };
}

/** Save order details, then create jobs only after Stripe confirms payment. */
export async function savePendingWebsiteOrder(body: CreateWebsiteOrderInput) {
  const sessionId = String(
    body.payment?.stripeCheckoutSessionId ||
      body.payment?.sessionId ||
      body.stripeCheckoutSessionId ||
      ''
  ).trim();
  if (!sessionId) {
    throw new HttpException(400, 'missing_session', 'stripeCheckoutSessionId is required');
  }

  const session = await getStripeCheckoutSession(sessionId);
  // Once paid, a code deactivated in the meantime must not block job creation.
  const promo = !body.promoCode
    ? null
    : isStripeCheckoutPaid(session)
      ? await findWebsitePromo(body.promoCode, promoCartProducts(body))
      : await requireWebsitePromo(body.promoCode, promoCartProducts(body));
  const paymentType = body.payment?.paymentType || 'full';
  const amount = roundMoney(Number(body.payment?.amount) || 0);
  const name = [body.customer.name, body.customer.firstName, body.customer.lastName]
    .map((part) => String(part || '').trim())
    .find(Boolean);
  const stripeAmount = roundMoney(Number(session.amount_total || 0) / 100);
  const setDoc: Record<string, unknown> = {
    customer: body.customer,
    items: body.items,
    products: body.products,
    notes: body.notes,
    promoCode: promo?.code || normalizePromoCode(body.promoCode) || undefined,
    paymentType,
    customerEmail: body.customer.email,
    status: 'pending',
    expiresAt: new Date(Date.now() + PENDING_TTL_MS),
  };
  if (name) setDoc.name = name;
  if (amount > 0) setDoc.amount = amount;
  if (Number(body.shipmentFee) > 0) setDoc.shipmentFee = roundMoney(Number(body.shipmentFee));
  if (body.installationType) setDoc.installationType = body.installationType;
  if (body.civilWork) setDoc.civilWork = body.civilWork;
  if (body.configuration || body.accessType || body.paintType || body.customColor) {
    setDoc.configuration = {
      ...(body.configuration || {}),
      ...(body.accessType ? { accessType: body.accessType } : {}),
      ...(body.paintType ? { paintType: body.paintType } : {}),
      ...(body.customColor != null ? { customColor: body.customColor } : {}),
    };
  }

  await WebsitePendingCheckout.findOneAndUpdate(
    { sessionId: session.id },
    {
      $set: setDoc,
      $setOnInsert: {
        sessionId: session.id,
        currency: (session.currency || process.env.STRIPE_CURRENCY || 'usd').toLowerCase(),
        ...(amount > 0 ? {} : { amount: stripeAmount }),
      },
    },
    { upsert: true, new: true }
  );

  if (!isStripeCheckoutPaid(session)) {
    logger.info('Website order stored pending Stripe payment', {
      sessionId: session.id,
      paymentStatus: session.payment_status,
      status: session.status,
    });
    watchPendingWebsitePayment(session.id);
    return {
      pending: true as const,
      sessionId: session.id,
      paymentType,
      paymentStatus: session.payment_status || 'unpaid',
      customer: {
        name: name || body.customer.email,
        email: body.customer.email,
        phone: body.customer.phone,
      },
      items: body.items,
    };
  }

  const result = await createWebsiteOrder(body);
  if (!result.jobs?.length) {
    throw new HttpException(500, 'order_create_failed', 'Website order could not be created');
  }

  await WebsitePendingCheckout.findOneAndUpdate(
    { sessionId: session.id },
    {
      $set: {
        status: 'completed',
        jobId: result.job._id,
        jobIds: result.jobs.map((job) => job._id),
      },
    }
  );

  return {
    pending: false as const,
    created: result.created,
    job: result.job,
    jobs: result.jobs,
    customer: result.customer,
    items: result.items,
    groups: result.groups,
  };
}

/** Create the Job Order from Stripe checkout.session.completed. */
export async function fulfillWebsiteCheckout(session: Stripe.Checkout.Session) {
  const inFlight = fulfillingSessions.get(session.id);
  if (inFlight) return inFlight;
  const run = fulfillWebsiteCheckoutOnce(session).finally(() => {
    fulfillingSessions.delete(session.id);
  });
  fulfillingSessions.set(session.id, run);
  return run;
}

async function fulfillWebsiteCheckoutOnce(session: Stripe.Checkout.Session) {
  if (session.metadata?.jobId) return null;
  if (!isStripeCheckoutPaid(session)) return null;

  const pending = await WebsitePendingCheckout.findOne({ sessionId: session.id });
  if (!pending && session.metadata?.source !== 'website') {
    return null;
  }
  if (pending?.status === 'completed') {
    if (pending.jobIds?.length) {
      const existingJobs = await Job.find({ _id: { $in: pending.jobIds } }).sort({ createdAt: 1 });
      if (existingJobs.length) return existingJobs[0];
    }
    if (pending.jobId) {
      const existing = await Job.findById(pending.jobId);
      if (existing) return existing;
    }
  }

  const customer = customerFromStripe(session, pending?.customer || null);
  let items = checkoutItemsFrom(pending?.items);
  if (!items.length) {
    items = checkoutItemsFrom(await cartItemsForSession(pending?.cartSessionId));
  }
  if (!items.length && session.metadata?.productSlug) {
    items = [
      {
        kind: 'product',
        slug: session.metadata.productSlug,
        qty: 1,
        accessType: session.metadata.accessType === 'twoWay' ? 'twoWay' : 'oneWay',
        customColor: false,
        ...(session.metadata.installationType === 'floor_standing' ||
        session.metadata.installationType === 'wall_mounted' ||
        session.metadata.installationType === 'wall_insert'
          ? { installationType: session.metadata.installationType }
          : {}),
      },
    ];
  }
  const paymentType = (pending?.paymentType ||
    session.metadata?.paymentType ||
    'full') as PaymentType;

  const result = await createWebsiteOrder({
    customer,
    items: items.length ? items : undefined,
    products: Array.isArray(pending?.products)
      ? (pending.products as CreateWebsiteOrderInput['products'])
      : undefined,
    payment: {
      stripeCheckoutSessionId: session.id,
      paymentType,
      amount: pending?.amount,
      shipmentFee: pending?.shipmentFee,
    },
    shipmentFee: pending?.shipmentFee,
    notes: pending?.notes,
    promoCode: pending?.promoCode || session.metadata?.promoCode || undefined,
    installationType:
      pending?.installationType ||
      (session.metadata?.installationType === 'floor_standing' ||
      session.metadata?.installationType === 'wall_mounted' ||
      session.metadata?.installationType === 'wall_insert'
        ? session.metadata.installationType
        : undefined),
    civilWork: pending?.civilWork,
    accessType:
      (pending?.configuration as { accessType?: 'oneWay' | 'twoWay' } | undefined)?.accessType ||
      (session.metadata?.accessType === 'twoWay' ? 'twoWay' : session.metadata?.accessType === 'oneWay' ? 'oneWay' : undefined),
    paintType: (pending?.configuration as { paintType?: string } | undefined)?.paintType,
    customColor: Boolean((pending?.configuration as { customColor?: boolean } | undefined)?.customColor),
    configuration: pending?.configuration as CreateWebsiteOrderInput['configuration'],
    fallbackProductName: pending?.name || session.line_items?.data?.[0]?.description || undefined,
  });

  if (pending) {
    await WebsitePendingCheckout.findOneAndUpdate(
      { sessionId: session.id },
      {
        $set: {
          status: 'completed',
          jobId: result.job._id,
          jobIds: result.jobs.map((job) => job._id),
        },
      }
    );
  }

  logger.info('Website checkout fulfilled from Stripe webhook', {
    sessionId: session.id,
    jobNumber: result.job.jobNumber,
    jobNumbers: result.jobs.map((job) => job.jobNumber),
    created: result.created,
  });

  return result.job;
}

export async function getWebsiteInvoice(sessionIdRaw: string, req?: Request) {
  const sessionId = String(sessionIdRaw || '').trim();
  if (!sessionId) {
    throw new HttpException(400, 'missing_session', 'Checkout session id is required');
  }
  if (!sessionId.startsWith('cs_')) {
    throw new HttpException(400, 'invalid_session', 'Unknown checkout session id');
  }
  const session = await getStripeCheckoutSession(sessionId);
  if (isStripeCheckoutPaid(session)) {
    await fulfillWebsiteCheckout(session);
  }
  const jobs = await Job.find({ stripeCheckoutSessionId: session.id }).sort({ createdAt: 1 });
  if (!jobs.length) {
    throw new HttpException(
      404,
      'invoice_not_found',
      'Invoice is not available until the website order is created after payment'
    );
  }
  return invoiceFromJobs(jobs, session.id, req);
}
