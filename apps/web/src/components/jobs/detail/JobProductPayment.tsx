import { useState } from 'react';
import { api, apiBlob } from '../../../api';
import { toast } from '../../Toast';
import { useRalCatalog } from '../../../hooks/useRalCatalog';
import type { RalCatalogItem } from '../../../lib/ral';
import type { JobCapabilities } from '../jobCapabilities';
import { formatMoney, jobPaymentAmounts, paymentStatusTone } from '../types';

type Props = {
  job: any;
  caps: JobCapabilities;
  onSendPaymentLink?: () => void;
  paymentLinkBusy?: boolean;
};

const KIND_LABEL: Record<string, string> = {
  product: 'Product',
  accessory: 'Accessory',
  custom_color: 'Custom color',
  civil_work: 'Civil work',
};

function findRal(catalog: RalCatalogItem[], code?: string | null) {
  const raw = String(code || '').trim();
  if (!raw) return null;
  const normalized = raw.toUpperCase().replace(/\s+/g, '');
  return (
    catalog.find((item) => {
      const codeNorm = String(item.code || '')
        .toUpperCase()
        .replace(/\s+/g, '');
      return (
        codeNorm === normalized ||
        codeNorm === `RAL${normalized}` ||
        `RAL${codeNorm}` === normalized
      );
    }) || null
  );
}

const INSTALLATION_LABEL: Record<string, string> = {
  floor_standing: 'Floor Standing',
  wall_mounted: 'Wall Mount',
  wall_insert: 'Wall Insert',
  ground_insert: 'Ground Insert',
};

function lineDetail(item: any) {
  const parts = [
    KIND_LABEL[item.kind] || 'Item',
    item.accessType === 'twoWay' ? 'Two-way' : item.accessType === 'oneWay' ? 'One-way' : null,
    INSTALLATION_LABEL[item.installationType] || null,
    item.customColor ? 'Custom color' : null,
  ].filter(Boolean);
  return parts.join(' · ');
}

export function JobProductPayment({
  job,
  caps,
  onSendPaymentLink,
  paymentLinkBusy,
}: Props) {
  const { formatRal, ralCatalog } = useRalCatalog();
  const [linkCopied, setLinkCopied] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  const orderItems = Array.isArray(job?.orderItems) ? job.orderItems : [];
  const productLine = orderItems.find((item: any) => item.kind === 'product');
  const paintFinish = String(job?.paintType || '').trim();
  const accessLabel =
    productLine?.accessType === 'twoWay'
      ? 'Two-way'
      : productLine?.accessType === 'oneWay'
        ? 'One-way'
        : null;
  const installationLabel = INSTALLATION_LABEL[productLine?.installationType] || null;
  const headline = productLine?.name || job?.boxTypeCode || 'Product';
  const boxType = job?.boxTypeCode ? String(job.boxTypeCode) : '';

  const paymentStatus = String(job?.paymentStatus || 'pending');
  const amounts = jobPaymentAmounts(job || {});
  const paidPct =
    amounts.total > 0 ? Math.min(100, Math.round((amounts.paid / amounts.total) * 100)) : 0;
  const fullyPaid = paymentStatus === 'paid';
  const depositAmount =
    job?.paymentType === 'deposit' && job?.depositAmount != null
      ? Number(job.depositAmount) || 0
      : 0;
  const balanceAfterDeposit = fullyPaid
    ? 0
    : depositAmount > 0
      ? Math.max(0, Math.round((amounts.total - depositAmount) * 100) / 100)
      : amounts.total;
  const linkAmount =
    job?.paymentType === 'deposit' && depositAmount > 0 && balanceAfterDeposit > 0
      ? balanceAfterDeposit
      : amounts.total;
  const tone = paymentStatusTone(paymentStatus);
  const stripeSessionId = String(job?.stripeCheckoutSessionId || '').trim();
  const paymentRef = String(job?.stripePaymentIntentId || '').trim();
  const stripePaymentId = /^(pi|py|ch)_/.test(paymentRef) ? paymentRef : '';
  const boxRal = findRal(ralCatalog, job?.boxColorRal);
  const doorRal = findRal(ralCatalog, job?.doorColorRal);

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => setCopiedId((current) => (current === value ? null : current)), 2000);
    } catch {
      window.prompt('Copy Stripe ID', value);
    }
  }

  async function copyLink() {
    const url = String(job?.stripePaymentLinkUrl || '');
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      window.prompt('Copy payment link', url);
    }
  }

  const paymentStory =
    paymentStatus === 'paid'
      ? 'Paid in full. Nothing left to collect.'
      : paymentStatus === 'refunded'
        ? 'This payment was refunded.'
        : paymentStatus === 'partial'
          ? `Deposit is in. ${formatMoney(amounts.remaining)} is still to collect.`
          : `Not paid yet. ${formatMoney(amounts.remaining)} is still to collect.`;
  const heroLabel = fullyPaid ? 'Paid' : paymentStatus === 'refunded' ? 'Refunded' : 'Still to collect';
  const heroAmount = fullyPaid ? amounts.total : amounts.remaining;
  const agreedAs =
    job?.paymentType === 'deposit' ? 'Agreed as a deposit, then the balance' : 'Agreed as full payment';
  const showStripe = Boolean(job?.stripeAmount != null || stripeSessionId || stripePaymentId);
  const taxAmount = Number(job?.taxAmount) || 0;
  const taxRate = Number(job?.taxRate) || 0;
  const discount = Number(job?.promoDiscount) || 0;
  const invoiceNumber = String(job?.invoiceNumber || '').trim();
  const showInvoice = Boolean(invoiceNumber || job?.invoiceSentAt);
  const jobId = String(job?._id || '');

  async function loadInvoice() {
    const [meta, blob] = await Promise.all([
      api<{ data: { invoiceNumber?: string; invoiceUrl?: string } }>(`/jobs/${jobId}/invoice`),
      apiBlob(`/jobs/${jobId}/invoice?format=pdf`),
    ]);
    return {
      blob,
      number: meta.data?.invoiceNumber || invoiceNumber || job?.jobNumber || 'invoice',
      url: meta.data?.invoiceUrl || '',
    };
  }

  async function viewInvoice() {
    if (!jobId || invoiceBusy) return;
    const tab = window.open('about:blank', '_blank');
    setInvoiceBusy(true);
    try {
      const invoice = await loadInvoice();
      const url = URL.createObjectURL(invoice.blob);
      if (tab) {
        tab.location.replace(url);
      } else {
        window.open(url, '_blank');
      }
    } catch (err) {
      tab?.close();
      toast.error(err instanceof Error ? err.message : 'Could not open invoice');
    } finally {
      setInvoiceBusy(false);
    }
  }

  async function downloadInvoice() {
    if (!jobId || invoiceBusy) return;
    setInvoiceBusy(true);
    try {
      const invoice = await loadInvoice();
      const url = URL.createObjectURL(invoice.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Invoice-${invoice.number}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not download invoice');
    } finally {
      setInvoiceBusy(false);
    }
  }

  async function shareInvoice() {
    if (!jobId || invoiceBusy) return;
    setInvoiceBusy(true);
    try {
      const invoice = await loadInvoice();
      const filename = `Invoice-${invoice.number}.pdf`;
      const file = new File([invoice.blob], filename, { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: filename,
          text: `Invoice ${invoice.number}`,
          files: [file],
        });
        return;
      }
      if (invoice.url && navigator.share) {
        await navigator.share({
          title: filename,
          text: `Invoice ${invoice.number}`,
          url: invoice.url,
        });
        return;
      }
      if (invoice.url) {
        await navigator.clipboard.writeText(invoice.url);
        toast.success('Invoice link copied');
        return;
      }
      const url = URL.createObjectURL(invoice.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Invoice downloaded');
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      toast.error(err instanceof Error ? err.message : 'Could not share invoice');
    } finally {
      setInvoiceBusy(false);
    }
  }

  return (
    <section className="jd-focus" aria-label="Product and payment">
      <article className="adm-card jd-focus-card jd-focus-product">
        <header className="jd-focus-head">
          <div>
            <p className="jd-focus-kicker">What was ordered</p>
            <h2 className="jd-focus-title">{headline}</h2>
            {boxType && headline !== boxType ? (
              <p className="jd-focus-sub">Box {boxType}</p>
            ) : null}
          </div>
          {orderItems.length > 0 ? (
            <span className="adm-badge">
              {orderItems.length} {orderItems.length === 1 ? 'item' : 'items'}
            </span>
          ) : null}
        </header>

        <dl className="jd-facts">
          <div>
            <dt>Box type</dt>
            <dd>{boxType || '—'}</dd>
          </div>
          {accessLabel ? (
            <div>
              <dt>Access</dt>
              <dd>{accessLabel}</dd>
            </div>
          ) : null}
          {installationLabel ? (
            <div>
              <dt>Installation</dt>
              <dd>{installationLabel}</dd>
            </div>
          ) : null}
          {paintFinish ? (
            <div>
              <dt>Paint finish</dt>
              <dd>{paintFinish}</dd>
            </div>
          ) : null}
          <div>
            <dt>Box color</dt>
            <dd className="jd-fact-color">
              <span
                className={`jd-swatch${boxRal?.hex ? '' : ' is-empty'}`}
                style={boxRal?.hex ? { background: boxRal.hex } : undefined}
                aria-hidden
              />
              {formatRal(job?.boxColorRal)}
            </dd>
          </div>
          <div>
            <dt>Door color</dt>
            <dd className="jd-fact-color">
              <span
                className={`jd-swatch${doorRal?.hex ? '' : ' is-empty'}`}
                style={doorRal?.hex ? { background: doorRal.hex } : undefined}
                aria-hidden
              />
              {formatRal(job?.doorColorRal)}
            </dd>
          </div>
        </dl>

        {orderItems.length > 0 ? (
          <div className="jd-included">
            <h3>Included items</h3>
            <ul className="jd-lines">
              {orderItems.map((item: any, index: number) => (
                <li key={`${item.kind || 'item'}-${item.slug || index}`} className="jd-line">
                  <div>
                    <strong>
                      {item.qty && item.qty !== 1 ? `${item.qty}× ` : ''}
                      {item.name || item.slug || 'Item'}
                    </strong>
                    <span>{lineDetail(item)}</span>
                  </div>
                  <div className="jd-line-price">
                    {item.listPrice != null && item.listPrice !== item.unitPrice ? (
                      <span>Was {formatMoney(item.listPrice)}</span>
                    ) : null}
                    {item.qty > 1 ? <span>{formatMoney(item.unitPrice)} each</span> : null}
                    <strong>{formatMoney(item.lineTotal)}</strong>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </article>

      <article className={`adm-card jd-focus-card jd-focus-pay is-${tone}`}>
        <header className="jd-focus-head">
          <div>
            <p className="jd-focus-kicker">Payment</p>
            <p className="jd-pay-story">{paymentStory}</p>
          </div>
          <span className={`adm-status ${tone}`}>{paymentStatus.replaceAll('_', ' ')}</span>
        </header>

        <div>
          <p className="jd-pay-amount-label">{heroLabel}</p>
          <p className="jd-pay-amount">{formatMoney(heroAmount)}</p>
          <p className="jd-focus-sub">{agreedAs}</p>
        </div>

        <div className="jd-pay-progress">
          <div className="jd-pay-track" aria-hidden>
            <div
              className={`jd-pay-fill is-${tone}`}
              style={{ width: `${fullyPaid ? 100 : paidPct}%` }}
            />
          </div>
          <p>
            {formatMoney(amounts.paid)} already paid
            {amounts.total > 0 ? ` of ${formatMoney(amounts.total)}` : ''}
          </p>
        </div>

        <div className="jd-pay-split">
          <div className="jd-pay-tile">
            <span>Already paid</span>
            <strong>{formatMoney(amounts.paid)}</strong>
          </div>
          <div className="jd-pay-tile">
            <span>Order total</span>
            <strong>{formatMoney(amounts.total)}</strong>
          </div>
        </div>

        {job?.orderSubtotal != null || Number(job?.shipmentFee) > 0 || depositAmount > 0 || taxAmount > 0 ? (
          <dl className="jd-facts">
            {job?.orderSubtotal != null ? (
              <div>
                <dt>Subtotal</dt>
                <dd>{formatMoney(job.orderSubtotal)}</dd>
              </div>
            ) : null}
            {discount > 0 ? (
              <div>
                <dt>Discount{job?.promoCode ? ` (${job.promoCode})` : ''}</dt>
                <dd>-{formatMoney(discount)}</dd>
              </div>
            ) : null}
            {Number(job?.shipmentFee) > 0 ? (
              <div>
                <dt>Shipping</dt>
                <dd>{formatMoney(job.shipmentFee)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Sales tax{taxRate > 0 ? ` (${taxRate}%)` : ''}</dt>
              <dd>{formatMoney(taxAmount)}</dd>
            </div>
            {depositAmount > 0 ? (
              <div>
                <dt>Deposit agreed</dt>
                <dd>{formatMoney(depositAmount)}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {showStripe ? (
          <div className="jd-stripe-block">
            <h3>Stripe</h3>
            {job?.stripeAmount != null ? (
              <dl className="jd-facts">
                <div>
                  <dt>Charged</dt>
                  <dd>{formatMoney(job.stripeAmount)}</dd>
                </div>
              </dl>
            ) : null}
            {stripeSessionId || stripePaymentId ? (
              <p className="jd-stripe-hint">Click an ID to copy it.</p>
            ) : null}
            {stripeSessionId ? (
              <div className="jd-stripe-row">
                <span>Checkout</span>
                <button
                  type="button"
                  className="jd-stripe-id"
                  title="Click to copy"
                  onClick={() => copyValue(stripeSessionId)}
                >
                  {copiedId === stripeSessionId ? 'Copied' : stripeSessionId}
                </button>
              </div>
            ) : null}
            {stripePaymentId ? (
              <div className="jd-stripe-row">
                <span>Payment</span>
                <button
                  type="button"
                  className="jd-stripe-id"
                  title="Click to copy"
                  onClick={() => copyValue(stripePaymentId)}
                >
                  {copiedId === stripePaymentId ? 'Copied' : stripePaymentId}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {caps.canMarkPaid && !fullyPaid ? (
          <div className="jd-pay-link">
            <div className="jd-pay-link-head">
              <span className="jd-pay-link-label">Ask the customer to pay</span>
              {job?.stripePaymentLinkSentAt ? (
                <span className="jd-pay-link-sent">
                  Link sent{' '}
                  {new Date(job.stripePaymentLinkSentAt).toLocaleString('en-US', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </span>
              ) : null}
            </div>
            <p className="jd-pay-link-note">
              Email a secure Stripe link
              {linkAmount > 0 ? ` for ${formatMoney(linkAmount)}` : ''}.
            </p>
            <div className="jd-pay-link-actions">
              <button
                type="button"
                className="btn-compact"
                disabled={paymentLinkBusy}
                onClick={() => onSendPaymentLink?.()}
              >
                {paymentLinkBusy
                  ? 'Sending…'
                  : job?.stripePaymentLinkSentAt
                    ? 'Resend email'
                    : 'Send payment link'}
              </button>
              {job?.stripePaymentLinkUrl ? (
                <button
                  type="button"
                  className={`secondary btn-compact${linkCopied ? ' is-copied' : ''}`}
                  onClick={copyLink}
                >
                  {linkCopied ? 'Copied' : 'Copy link'}
                </button>
              ) : null}
            </div>
            {job?.stripePaymentLinkUrl ? (
              <button type="button" className="jd-pay-link-url" title="Click to copy" onClick={copyLink}>
                {String(job.stripePaymentLinkUrl).replace(/^https?:\/\//, '')}
              </button>
            ) : null}
          </div>
        ) : null}

        {showInvoice ? (
          <div className="jd-invoice">
            <div className="jd-invoice-head">
              <div>
                <p className="jd-pay-link-label">Invoice</p>
                <strong>{invoiceNumber || `INV-${job?.jobNumber || ''}`}</strong>
              </div>
              <div className="jd-pay-link-actions">
                <button
                  type="button"
                  className="btn-compact"
                  disabled={invoiceBusy}
                  onClick={() => viewInvoice()}
                >
                  {invoiceBusy ? 'Please wait…' : 'View'}
                </button>
                <button
                  type="button"
                  className="secondary btn-compact"
                  disabled={invoiceBusy}
                  onClick={() => downloadInvoice()}
                >
                  Download
                </button>
                <button
                  type="button"
                  className="secondary btn-compact"
                  disabled={invoiceBusy}
                  onClick={() => shareInvoice()}
                >
                  Share
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </article>
    </section>
  );
}
