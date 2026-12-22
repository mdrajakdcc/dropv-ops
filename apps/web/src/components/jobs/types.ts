import { STAGE_META, formatUsd, type JobStatus } from '@dropv-ops/shared';
import { googleMapsLinkFromLocation } from '../../lib/googleMaps';
import type { JobBoardMode } from './jobCapabilities';

export type DeliveryAddress = {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  zip?: string;
  country?: string;
};

export type JobRow = {
  _id: string;
  jobNumber: string;
  status: string;
  source?: 'website' | 'manual';
  paymentStatus?: string;
  paymentType?: string;
  amount?: number;
  depositAmount?: number;
  orderSubtotal?: number;
  shipmentFee?: number;
  promoDiscount?: number;
  taxRate?: number;
  taxAmount?: number;
  orderTotal?: number;
  stripeAmount?: number;
  currency?: string;
  invoiceNumber?: string;
  invoiceSentAt?: string;
  orderItems?: Array<{
    kind?: 'product' | 'accessory' | 'civil_work' | 'custom_color';
    slug?: string;
    name?: string;
    qty?: number;
    listPrice?: number;
    unitPrice?: number;
    customColorPrice?: number;
    lineTotal?: number;
    accessType?: string;
    customColor?: boolean;
    installationType?: string;
  }>;
  boxTypeCode?: string;
  boxColorRal?: string;
  doorColorRal?: string;
  paintType?: string;
  deliveryAddress?: DeliveryAddress | null;
  timezone?: string;
  deliveryStatus?: string;
  customerId?: {
    _id?: string;
    name?: string;
    email?: string;
    phone?: string;
    addressLine?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    zip?: string;
    mapsPin?: { lat?: number; lng?: number; url?: string } | null;
  } | null;
  engineerId?: { _id?: string; name?: string; email?: string } | null;
  salesOwnerId?: { _id?: string; name?: string } | null;
  driverId?: { _id?: string; name?: string } | null;
  stageDeadlines?: Partial<Record<string, string | Date>> | null;
  createdAt?: string;
  updatedAt?: string;
};

/** True when the current stage deadline is in the past. */
export function isJobDelayed(job: Pick<JobRow, 'status' | 'stageDeadlines'>, now = new Date()) {
  const deadline = job.stageDeadlines?.[job.status];
  if (!deadline) return false;
  return new Date(deadline) < now;
}

/** "123 Main St, Apt 4, Austin, TX 78701" */
export function formatUsAddress(a?: DeliveryAddress | null): string {
  if (!a) return '';
  const cityLine = [a.city, [a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return [a.line1, a.line2, cityLine].filter(Boolean).join(', ');
}

/** Delivery address snapshot on the job, falling back to the customer's address */
export function jobAddress(job: Pick<JobRow, 'deliveryAddress' | 'customerId'>): DeliveryAddress | null {
  if (job.deliveryAddress?.line1) return job.deliveryAddress;
  const c = job.customerId;
  if (!c) return null;
  return { line1: c.addressLine, line2: c.addressLine2, city: c.city, state: c.state, zip: c.zip };
}

export function customerMapsUrl(
  customer?: {
    addressLine?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    zip?: string;
    mapsPin?: { lat?: number; lng?: number; url?: string } | null;
  } | null
): string {
  if (!customer) return '';
  const address = formatUsAddress({
    line1: customer.addressLine,
    line2: customer.addressLine2,
    city: customer.city,
    state: customer.state,
    zip: customer.zip,
  });
  return googleMapsLinkFromLocation({
    url: customer.mapsPin?.url,
    lat: customer.mapsPin?.lat,
    lng: customer.mapsPin?.lng,
    address,
  });
}

export function statusLabel(status: string) {
  return (
    (STAGE_META as Record<string, { label?: string }>)[status]?.label || status.replaceAll('_', ' ')
  );
}

/** Kept for older call sites — dropV has one pipeline */
export function displayStatus(job: JobRow, _boardMode: JobBoardMode = 'main') {
  return job.status as JobStatus;
}

export function formatMoney(amount?: number) {
  if (amount == null || Number.isNaN(amount)) return '—';
  return formatUsd(amount);
}

/** Grand total (incl. tax & shipping) when known, else the base amount */
export function jobTotal(job: { orderTotal?: number; amount?: number }) {
  return Number(job.orderTotal ?? job.amount) || 0;
}

/** Collected vs still owed, matching dashboard / job detail payment split. */
export function jobPaymentAmounts(job: {
  amount?: number;
  orderTotal?: number;
  paymentStatus?: string;
  paymentType?: string;
  depositAmount?: number;
}) {
  const total = jobTotal(job);
  const status = job.paymentStatus || 'pending';
  if (status === 'paid') {
    return { total, paid: total, remaining: 0 };
  }
  const deposit =
    job.paymentType === 'deposit' && job.depositAmount != null
      ? Math.max(0, Number(job.depositAmount) || 0)
      : 0;
  if (status === 'partial' && deposit > 0) {
    const paid = Math.min(deposit, total);
    const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
    return { total, paid, remaining };
  }
  return { total, paid: 0, remaining: total };
}

/** Maps payment status to adm-status tone: paid=on, partial/pending=warn, else=off */
export function paymentStatusTone(status?: string): 'on' | 'warn' | 'off' {
  const s = status || 'pending';
  if (s === 'paid') return 'on';
  if (s === 'partial' || s === 'pending') return 'warn';
  return 'off';
}
