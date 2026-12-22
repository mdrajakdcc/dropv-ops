import type { Request } from 'express';
import { HttpException } from '../../core/error-handlers/httpException';
import type { ICustomer } from '../Customers/customer.model';
import { Customer } from '../Customers/customer.model';
import type { IJob, IJobOrderItem } from '../Jobs/job.model';
import { Job } from '../Jobs/job.model';
import { sendEmail } from '../Integrations/mail.service';
import { logger } from '../../core/logger';
import { ContactInfo } from '../Contact/contact.model';
import { renderWebsiteInvoicePdf } from './website.invoice.pdf';
import { BRAND } from '@dropv-ops/shared';
import { orderTableHtml, renderLayout } from '../Email/templates/layout';

export type WebsiteInvoiceLine = {
  jobNumber: string;
  kind: string;
  name: string;
  detail: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
};

export type WebsiteInvoice = {
  invoiceNumber: string;
  issuedAt: string;
  sessionId?: string;
  currency: string;
  paid: boolean;
  paymentStatus: string;
  paymentType: string;
  paymentRef?: string;
  seller: {
    name: string;
    address: string;
    taxId?: string;
    email: string;
    phone?: string;
    website: string;
  };
  customer: {
    name: string;
    email?: string;
    phone?: string;
    companyName?: string;
    address?: string;
  };
  jobs: Array<{
    jobId: string;
    jobNumber: string;
    paymentStatus: string;
    paymentType: string;
    amount: number;
    stripeAmount?: number;
    items: WebsiteInvoiceLine[];
  }>;
  items: WebsiteInvoiceLine[];
  subtotal: number;
  discount: number;
  shipmentFee: number;
  taxRate: number;
  taxAmount: number;
  amountPaid: number;
  total: number;
  invoiceUrl?: string;
};

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function currencyCode(raw?: string) {
  return (raw || process.env.STRIPE_CURRENCY || 'USD').toUpperCase();
}

function money(value: number, currency = 'USD') {
  const amount = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
}

function pickDetail(...values: Array<string | undefined>) {
  for (const value of values) {
    const trimmed = String(value || '').trim();
    if (trimmed) return trimmed;
  }
  return '';
}

function websiteHref(raw: string) {
  const value = raw.trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value)) return value.replace(/\/$/, '');
  return `https://${value.replace(/^\/+/, '')}`.replace(/\/$/, '');
}

async function sellerDetails() {
  const contact = await ContactInfo.findOne({ key: 'website' });
  const website = websiteHref(
    pickDetail(contact?.website, process.env.INVOICE_WEBSITE, BRAND.website)
  );
  return {
    name: pickDetail(process.env.INVOICE_LEGAL_NAME, BRAND.name),
    address: pickDetail(process.env.INVOICE_ADDRESS, BRAND.address),
    taxId: pickDetail(process.env.INVOICE_TAX_ID) || undefined,
    email: pickDetail(contact?.email, process.env.INVOICE_EMAIL, BRAND.supportEmail),
    phone: pickDetail(contact?.phone, process.env.INVOICE_PHONE, BRAND.supportPhone),
    website,
  };
}

function customerAddress(customer?: ICustomer | null) {
  const cityLine = [customer?.city, [customer?.state, customer?.zip].filter(Boolean).join(' ')]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
  return [customer?.addressLine, customer?.addressLine2, cityLine]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join(', ');
}

function kindLabel(kind?: string) {
  if (kind === 'accessory') return 'Accessory';
  if (kind === 'custom_color') return 'Custom color';
  if (kind === 'civil_work') return 'Civil work';
  return 'Product';
}

function itemDetail(item: IJobOrderItem) {
  return [
    item.accessType === 'twoWay' ? 'Two-way' : item.accessType === 'oneWay' ? 'One-way' : '',
    item.customColor ? 'Custom color' : '',
    item.boxColorRal && item.doorColorRal
      ? `Body ${item.boxColorRal} / Doors ${item.doorColorRal}`
      : item.boxColorRal || item.doorColorRal || '',
    item.paintType || '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function publicApiOrigin(req?: Request) {
  const fromEnv = (process.env.OPS_API_PUBLIC_URL || process.env.OPS_WEB_URL || '')
    .trim()
    .replace(/\/$/, '')
    .replace(/\/success-payment$/i, '');
  if (fromEnv) return fromEnv;
  if (req) {
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
      .split(',')[0]
      .trim();
    const host = String(req.headers['x-forwarded-host'] || req.get('host') || '')
      .split(',')[0]
      .trim();
    if (host) return `${proto}://${host}`;
  }
  if (process.env.NODE_ENV === 'production') return 'https://ops.dropv.com';
  return `http://localhost:${process.env.PORT || 4100}`;
}

function invoiceUrlFor(sessionId?: string, req?: Request) {
  if (!sessionId) return undefined;
  const path = `/api/v1/website/invoice?sessionId=${encodeURIComponent(sessionId)}&format=pdf`;
  return `${publicApiOrigin(req)}${path}`;
}

function linesForJob(job: IJob): WebsiteInvoiceLine[] {
  return (job.orderItems || []).map((item) => ({
    jobNumber: job.jobNumber,
    kind: item.kind,
    name: item.name,
    detail: itemDetail(item),
    qty: item.qty,
    unitPrice: roundMoney(item.unitPrice),
    lineTotal: roundMoney(item.lineTotal),
  }));
}

export async function buildWebsiteJobInvoice(opts: {
  jobs: IJob[];
  customer?: ICustomer | null;
  sessionId?: string;
  req?: Request;
}): Promise<WebsiteInvoice> {
  const jobs = opts.jobs.slice().sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  if (!jobs.length) {
    throw new Error('No jobs to invoice');
  }

  const invoiceNumber =
    jobs.find((job) => job.invoiceNumber)?.invoiceNumber || `INV-${jobs[0].jobNumber}`;
  const missingNumber = jobs.filter((job) => job.invoiceNumber !== invoiceNumber);
  if (missingNumber.length) {
    await Job.updateMany(
      { _id: { $in: missingNumber.map((job) => job._id) } },
      { $set: { invoiceNumber } }
    );
    for (const job of missingNumber) job.invoiceNumber = invoiceNumber;
  }

  const jobBlocks = jobs.map((job) => ({
    jobId: job._id.toString(),
    jobNumber: job.jobNumber,
    paymentStatus: job.paymentStatus,
    paymentType: job.paymentType,
    amount: roundMoney(job.amount),
    stripeAmount: job.stripeAmount != null ? roundMoney(job.stripeAmount) : undefined,
    items: linesForJob(job),
  }));
  const items = jobBlocks.flatMap((job) => job.items);
  const subtotal = roundMoney(
    jobs.reduce((sum, job) => sum + (Number(job.orderSubtotal) || Number(job.amount) || 0), 0)
  );
  const shipmentFee = roundMoney(jobs.reduce((sum, job) => sum + (Number(job.shipmentFee) || 0), 0));
  const discount = roundMoney(jobs.reduce((sum, job) => sum + (Number(job.promoDiscount) || 0), 0));
  const taxAmount = roundMoney(jobs.reduce((sum, job) => sum + (Number(job.taxAmount) || 0), 0));
  const taxRate = Number(jobs[0].taxRate) || 0;
  const total = roundMoney(
    jobs.reduce((sum, job) => sum + (Number(job.orderTotal) || Number(job.amount) || 0), 0)
  );
  const paidSoFar = jobs.reduce((sum, job) => {
    if (job.paymentStatus === 'paid') return sum + (Number(job.stripeAmount) || Number(job.orderTotal) || Number(job.amount) || 0);
    if (job.paymentStatus === 'partial') return sum + (Number(job.stripeAmount) || Number(job.depositAmount) || 0);
    return sum;
  }, 0);
  const amountPaid = roundMoney(paidSoFar);
  const paid = jobs.every((job) => job.paymentStatus === 'paid' || job.paymentStatus === 'partial');
  const payload: WebsiteInvoice = {
    invoiceNumber,
    issuedAt: (jobs[0].createdAt || new Date()).toISOString().slice(0, 10),
    sessionId: opts.sessionId || jobs[0].stripeCheckoutSessionId,
    currency: currencyCode(jobs[0].currency),
    paid,
    paymentStatus: paid && jobs.every((job) => job.paymentStatus === 'paid') ? 'paid' : jobs[0].paymentStatus,
    paymentType: jobs[0].paymentType,
    paymentRef: jobs[0].stripePaymentIntentId,
    seller: await sellerDetails(),
    customer: {
      name: opts.customer?.name || 'Customer',
      email: opts.customer?.email,
      phone: opts.customer?.phone,
      companyName: opts.customer?.companyName,
      address: customerAddress(opts.customer),
    },
    jobs: jobBlocks,
    items,
    subtotal,
    discount,
    shipmentFee,
    taxRate,
    taxAmount,
    amountPaid,
    total,
  };

  return {
    ...payload,
    invoiceUrl: invoiceUrlFor(payload.sessionId, opts.req),
  };
}

function invoiceCustomerEmailHtml(opts: { firstName: string; invoice: WebsiteInvoice }): string {
  const { firstName, invoice } = opts;
  const viewUrl =
    invoice.invoiceUrl && /^https?:\/\//i.test(invoice.invoiceUrl) ? invoice.invoiceUrl : '';
  const totals = [
    { label: 'Subtotal', value: money(invoice.subtotal, invoice.currency) },
    ...(invoice.discount > 0 ? [{ label: 'Discount', value: '-' + money(invoice.discount, invoice.currency) }] : []),
    ...(invoice.shipmentFee > 0 ? [{ label: 'Shipping', value: money(invoice.shipmentFee, invoice.currency) }] : []),
    ...(invoice.taxAmount > 0
      ? [{ label: `Sales tax${invoice.taxRate ? ` (${invoice.taxRate}%)` : ''}`, value: money(invoice.taxAmount, invoice.currency) }]
      : []),
    { label: 'Total', value: money(invoice.total, invoice.currency), strong: true },
  ];
  return renderLayout({
    preheader: `Invoice ${invoice.invoiceNumber} — payment received`,
    eyebrow: `Invoice ${invoice.invoiceNumber}`,
    title: 'Payment received',
    intro: [
      `Hi ${firstName},`,
      `Thank you for your ${BRAND.name} order. Your payment is confirmed and your invoice is attached as a PDF.`,
    ],
    highlight: {
      label: 'Amount paid',
      value: money(invoice.amountPaid, invoice.currency),
      sub: `Order ${invoice.jobs.map((job) => job.jobNumber).join(', ')}`,
    },
    extraHtml: orderTableHtml(
      invoice.items.map((item) => ({
        name: item.name,
        qty: item.qty,
        total: money(item.lineTotal, invoice.currency),
      })),
      totals
    ),
    cta: viewUrl ? { label: 'View invoice PDF', url: viewUrl } : undefined,
    note: 'A PDF copy of this invoice is attached for your records.',
  });
}

export async function sendWebsiteOrderInvoice(opts: {
  jobs: IJob[];
  customer: ICustomer;
}): Promise<{ sent: boolean; skipped?: boolean; invoiceNumber?: string }> {
  const jobs = opts.jobs.filter(Boolean);
  if (!jobs.length) return { sent: false, skipped: true };
  const email = String(opts.customer.email || '').trim().toLowerCase();
  if (!email) {
    logger.warn('Website invoice email skipped — customer has no email', {
      jobNumbers: jobs.map((job) => job.jobNumber),
    });
    return { sent: false, skipped: true };
  }
  const payable = jobs.some((job) => job.paymentStatus === 'paid' || job.paymentStatus === 'partial');
  if (!payable) return { sent: false, skipped: true };
  if (jobs.every((job) => job.invoiceSentAt)) {
    return { sent: false, skipped: true, invoiceNumber: jobs[0].invoiceNumber };
  }

  const invoice = await buildWebsiteJobInvoice({
    jobs,
    customer: opts.customer,
    sessionId: jobs[0].stripeCheckoutSessionId,
  });
  const firstName = opts.customer.name.trim().split(/\s+/)[0] || 'there';
  const jobLabel = jobs.map((job) => job.jobNumber).join(', ');
  const subject = `Your invoice ${invoice.invoiceNumber} · payment received`;
  const pdf = await renderWebsiteInvoicePdf(invoice);
  const text = [
    `Hi ${firstName},`,
    '',
    `Thank you for your ${BRAND.name} order. Your payment is confirmed.`,
    '',
    `Invoice: ${invoice.invoiceNumber}`,
    `Job: ${jobLabel}`,
    `Amount paid: ${money(invoice.amountPaid, invoice.currency)}`,
    ...(invoice.shipmentFee > 0
      ? [`Shipping: ${money(invoice.shipmentFee, invoice.currency)}`]
      : []),
    ...(invoice.taxAmount > 0 ? [`Sales tax: ${money(invoice.taxAmount, invoice.currency)}`] : []),
    `Total: ${money(invoice.total, invoice.currency)}`,
    '',
    'Your official invoice is attached as a PDF.',
    '',
    `Questions? Reply to this email or contact ${invoice.seller.email}.`,
    '',
    `— ${invoice.seller.name}`,
    invoice.seller.website.replace(/^https?:\/\//, ''),
  ].join('\n');

  const result = await sendEmail({
    to: email,
    subject,
    text,
    html: invoiceCustomerEmailHtml({ firstName, invoice }),
    attachments: [
      {
        filename: `Invoice-${invoice.invoiceNumber}.pdf`,
        content: pdf,
        contentType: 'application/pdf',
      },
    ],
  });

  if (result.sent) {
    await Job.updateMany(
      { _id: { $in: jobs.map((job) => job._id) } },
      { $set: { invoiceNumber: invoice.invoiceNumber, invoiceSentAt: new Date() } }
    );
    logger.info('Website invoice emailed to customer', {
      invoiceNumber: invoice.invoiceNumber,
      jobNumbers: jobs.map((job) => job.jobNumber),
      to: email,
    });
  }

  return { ...result, invoiceNumber: invoice.invoiceNumber };
}

export async function invoiceFromJobId(jobId: string, req?: Request): Promise<WebsiteInvoice> {
  const job = await Job.findById(jobId);
  if (!job) {
    throw new HttpException(404, 'not_found', 'Job not found');
  }
  let jobs: IJob[] = [job];
  const sessionId = String(job.stripeCheckoutSessionId || '').trim();
  if (sessionId) {
    jobs = await Job.find({ stripeCheckoutSessionId: sessionId }).sort({ createdAt: 1 });
    if (!jobs.length) jobs = [job];
  }
  const customer = jobs[0]?.customerId ? await Customer.findById(jobs[0].customerId) : null;
  const invoice = await buildWebsiteJobInvoice({ jobs, customer, sessionId, req });
  if (!invoice.invoiceUrl) {
    invoice.invoiceUrl = `${publicApiOrigin(req)}/api/v1/jobs/${jobId}/invoice?format=pdf`;
  }
  return invoice;
}

export { renderWebsiteInvoicePdf } from './website.invoice.pdf';

export async function invoiceFromJobs(
  jobs: IJob[],
  sessionId?: string,
  req?: Request
): Promise<WebsiteInvoice> {
  const customer = jobs[0]?.customerId
    ? await Customer.findById(jobs[0].customerId)
    : null;
  return buildWebsiteJobInvoice({ jobs, customer, sessionId, req });
}
