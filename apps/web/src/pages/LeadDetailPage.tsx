import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  LEAD_SOURCES,
  PAINT_TYPES,
  PAYMENT_TYPES,
  US_PHONE_HINT,
  US_PHONE_PLACEHOLDER,
  US_STATES,
  findUsState,
  formatUsPhoneDisplay,
  formatUsd,
  isValidUsPhone,
  isValidZip,
  normalizeUsPhone,
  roundMoney,
  salesTaxAmount,
} from '@dropv-ops/shared';
import { api, can } from '../api';
import { useAuth } from '../auth';
import { LeadStatusSelector } from '../components/leads/LeadStatusSelector';
import { LocationMapPicker } from '../components/leads/LocationMapPicker';
import { CopyMapsLink } from '../components/CopyMapsLink';
import { US_MAP_CENTER, googleMapsLinkFromLocation, isPlaceholderMapsPin } from '../lib/googleMaps';
import { formatMoney, sourceLabel, stageLabel } from '../components/leads/types';
import { toast } from '../components/Toast';
import { Typeahead } from '../components/Typeahead';
import { PhoneInput } from '../components/PhoneInput';
import { formatRalLabel } from '../lib/ral';

type LeadEditDraft = {
  name: string;
  email: string;
  phone: string;
  source: string;
  notes: string;
  addressLine: string;
  addressLine2: string;
  city: string;
  state: string;
  zip: string;
  mapsPin: { lat: number; lng: number; url: string };
  boxTypeCode: string;
  boxColorRal: string;
  doorColorRal: string;
  paintType: '' | 'glossy' | 'matt';
  amount: string;
  paymentType: '' | 'full' | 'deposit';
  depositAmount: string;
  productSlug: string;
};

const DEFAULT_MAPS_PIN = US_MAP_CENTER;

/** Normalise a stored state (code or name) to a 2-letter code, or '' */
function stateCode(value: unknown): string {
  return findUsState(typeof value === 'string' ? value : '')?.code || '';
}

function moneyNumber(value: string | number | null | undefined) {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function pendingAmount(
  total: string | number | null | undefined,
  deposit: string | number | null | undefined,
  paymentStatus?: string | null
) {
  if (paymentStatus === 'paid') return 0;
  return Math.max(0, Math.round((moneyNumber(total) - moneyNumber(deposit)) * 100) / 100);
}

function defaultDepositAmount(total: string | number | null | undefined) {
  const amount = moneyNumber(total);
  if (!(amount > 0)) return '';
  return String(Math.round(amount * 0.3 * 100) / 100);
}

function leadDepositAmount(lead: any): number | undefined {
  const fromLead = lead?.depositAmount;
  if (fromLead != null && Number(fromLead) > 0) return Number(fromLead);
  const fromJob = lead?.jobId && typeof lead.jobId === 'object' ? lead.jobId.depositAmount : undefined;
  if (fromJob != null && Number(fromJob) > 0) return Number(fromJob);
  return undefined;
}

function rawMapsPin(lead: any): { lat: number; lng: number; url?: string } | null {
  const customer = lead?.customerId && typeof lead.customerId === 'object' ? lead.customerId : null;
  const pin =
    lead?.mapsPin?.lat != null && lead?.mapsPin?.lng != null
      ? lead.mapsPin
      : customer?.mapsPin?.lat != null && customer?.mapsPin?.lng != null
        ? customer.mapsPin
        : null;
  if (!pin) return null;
  const lat = Number(pin.lat);
  const lng = Number(pin.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const url = typeof pin.url === 'string' ? pin.url.trim() : '';
  // Ignore pins that are only the default map center (never explicitly chosen)
  if (!url && isPlaceholderMapsPin(lat, lng)) return null;
  return { lat, lng, url: url || undefined };
}

function locationFromLead(lead: any) {
  const customer = lead?.customerId && typeof lead.customerId === 'object' ? lead.customerId : null;
  const pin = rawMapsPin(lead);
  return {
    addressLine: lead?.addressLine || customer?.addressLine || '',
    addressLine2: lead?.addressLine2 || customer?.addressLine2 || '',
    city: lead?.city || customer?.city || '',
    state: stateCode(lead?.state) || stateCode(customer?.state),
    zip: lead?.zip || customer?.zip || '',
    mapsPin: pin
      ? {
          lat: pin.lat,
          lng: pin.lng,
          url: pin.url || `https://www.google.com/maps?q=${pin.lat},${pin.lng}`,
        }
      : {
          lat: DEFAULT_MAPS_PIN.lat,
          lng: DEFAULT_MAPS_PIN.lng,
          url: '',
        },
  };
}

function draftFromLead(lead: any): LeadEditDraft {
  const location = locationFromLead(lead);
  return {
    name: lead?.name || '',
    email: lead?.email || '',
    phone: lead?.phone ? formatUsPhoneDisplay(lead.phone) : '',
    source: lead?.source || 'website',
    notes: lead?.notes || '',
    ...location,
    boxTypeCode: lead?.boxTypeCode || '',
    boxColorRal: lead?.boxColorRal || '',
    doorColorRal: lead?.doorColorRal || '',
    paintType: lead?.paintType || '',
    amount: lead?.amount != null && lead.amount !== '' ? String(lead.amount) : '',
    paymentType: lead?.paymentType || '',
    depositAmount:
      leadDepositAmount(lead) != null ? String(leadDepositAmount(lead)) : '',
    productSlug: lead?.productSlug || '',
  };
}

/** Product from the Ops Products section (public listing: active products only). */
type OpsProduct = {
  slug: string;
  name: string;
  model?: string;
  price?: number;
  discountPrice?: number;
  stock?: number;
};

function listPriceForProduct(product?: OpsProduct | null): number | undefined {
  const n = Number(product?.discountPrice || product?.price);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function productLabel(product: OpsProduct): string {
  const price = listPriceForProduct(product);
  return price != null ? `${product.name} — ${formatUsd(price)}` : product.name;
}

type RalColor = {
  code: string;
  name: string;
  hex?: string;
};

const emptyWin = {
  customer: {
    type: 'individual',
    name: '',
    email: '',
    phone: '',
    companyName: '',
    addressLine: '',
    addressLine2: '',
    city: '',
    state: '',
    zip: '',
    mapsPin: {
      lat: DEFAULT_MAPS_PIN.lat,
      lng: DEFAULT_MAPS_PIN.lng,
      url: '',
    },
  },
  boxTypeCode: '',
  boxColorRal: 'RAL7016',
  doorColorRal: 'RAL9016',
  paintType: 'matt' as 'glossy' | 'matt',
  amount: 0,
  paymentType: 'full' as 'full' | 'deposit',
  depositAmount: 0,
  /** Shipping fee (USD), kept as text so the field can be blank */
  shipmentFee: '',
  /** Sales tax %, kept as text; defaulted from the state's rate */
  taxRate: '',
  paymentStatus: 'pending' as 'pending' | 'partial' | 'paid' | 'refunded',
  notes: '',
  productSlug: '',
};

/** Build conversion form from the latest lead record (product + location + contacts). */
function winFromLead(lead: any, previous = emptyWin) {
  const location = locationFromLead(lead);
  const amount =
    lead?.amount != null && Number(lead.amount) > 0 ? Number(lead.amount) : previous.amount || 0;
  const paymentType =
    lead?.paymentType === 'deposit' || lead?.paymentType === 'full'
      ? lead.paymentType
      : previous.paymentType;
  return {
    ...previous,
    customer: {
      ...previous.customer,
      type: previous.customer.type || 'individual',
      name: lead?.name || previous.customer.name || '',
      email: lead?.email || previous.customer.email || '',
      phone: lead?.phone
        ? formatUsPhoneDisplay(lead.phone)
        : previous.customer.phone || '',
      addressLine: location.addressLine || previous.customer.addressLine || '',
      addressLine2: location.addressLine2 || previous.customer.addressLine2 || '',
      city: location.city || previous.customer.city || '',
      state: location.state || previous.customer.state || '',
      zip: location.zip || previous.customer.zip || '',
      mapsPin: location.mapsPin,
    },
    boxTypeCode: lead?.boxTypeCode || previous.boxTypeCode,
    boxColorRal: lead?.boxColorRal || previous.boxColorRal,
    doorColorRal: lead?.doorColorRal || previous.doorColorRal,
    paintType: (lead?.paintType === 'glossy' || lead?.paintType === 'matt'
      ? lead.paintType
      : previous.paintType) as 'glossy' | 'matt',
    amount,
    paymentType,
    depositAmount:
      paymentType === 'deposit'
        ? leadDepositAmount(lead) ||
          (previous.depositAmount > 0 ? previous.depositAmount : Math.round(amount * 0.3))
        : 0,
    paymentStatus: lead?.jobId?.paymentStatus || previous.paymentStatus || 'pending',
    notes: lead?.notes || '',
    productSlug: lead?.productSlug || previous.productSlug || '',
  };
}

function Icon({ name }: { name: 'arrow' | 'mail' | 'phone' | 'user' | 'globe' | 'briefcase' | 'check' }) {
  const paths = {
    arrow: <path d="m15 18-6-6 6-6" />,
    mail: <><rect width="18" height="14" x="3" y="5" rx="2" /><path d="m3 7 9 6 9-6" /></>,
    phone: <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.78.62 2.63a2 2 0 0 1-.45 2.11L8 9.73a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.85.29 1.73.5 2.63.62A2 2 0 0 1 22 16.92Z" />,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18" /></>,
    briefcase: <><rect width="20" height="14" x="2" y="7" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2 12h20" /></>,
    check: <path d="m5 12 4 4L19 6" />,
  };
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="lead-field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

function formatDetailDate(value?: string | Date | null, includeTime = false) {
  if (!value) return 'Not provided';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not provided';
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    ...(includeTime ? { timeStyle: 'short' as const } : {}),
  }).format(date);
}

function formatDetailLabel(value?: string | null) {
  if (!value) return 'Not provided';
  return value
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function relatedId(value: any) {
  if (!value) return null;
  return String(typeof value === 'object' ? value._id : value);
}

function LeadDetailSkeleton() {
  return (
    <div className="lead-page lead-skeleton" aria-label="Loading lead" aria-busy="true">
      <div className="skeleton-line is-small" />
      <div className="skeleton-line is-title" />
      <div className="lead-stat-grid">
        {[1, 2, 3, 4].map((item) => <div className="lead-stat-card skeleton-block" key={item} />)}
      </div>
      <div className="skeleton-block is-panel" />
      <span className="sr-only">Loading lead details…</span>
    </div>
  );
}

export function LeadDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const canUpdateLead = can(user, 'leads:update', 'leads:update_own');
  const canPickCatalog = can(
    user,
    'leads:create',
    'leads:update',
    'leads:update_own',
    'leads:read',
    'leads:read_own'
  );
  const [lead, setLead] = useState<any>(null);
  const [products, setProducts] = useState<OpsProduct[]>([]);
  const [ralColors, setRalColors] = useState<RalColor[]>([]);
  const [win, setWin] = useState(emptyWin);
  const [tab, setTab] = useState<'overview' | 'convert'>('overview');
  const [updatingStage, setUpdatingStage] = useState(false);
  const [converting, setConverting] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<LeadEditDraft | null>(null);
  const [stateRate, setStateRate] = useState<number | null>(null);
  const [rateTouched, setRateTouched] = useState(false);
  const winState = win.customer.state;

  // Default the sales-tax rate from the admin table for the delivery state
  useEffect(() => {
    if (!winState) {
      setStateRate(null);
      return;
    }
    let cancelled = false;
    api<{ data: { rate: number } }>(`/sales-tax/${winState}`)
      .then((r) => {
        if (cancelled) return;
        setStateRate(r.data.rate);
        if (!rateTouched) setWin((current) => ({ ...current, taxRate: String(r.data.rate) }));
      })
      .catch(() => {
        if (!cancelled) setStateRate(null);
      });
    return () => {
      cancelled = true;
    };
  }, [winState, rateTouched]);

  const winSubtotal = moneyNumber(win.amount);
  const winShipping = moneyNumber(win.shipmentFee);
  const winRate = moneyNumber(win.taxRate);
  const winTax = salesTaxAmount(winSubtotal, winRate);
  const winTotal = roundMoney(winSubtotal + winShipping + winTax);

  async function load() {
    const l = await api<{ data: any }>(`/leads/${id}`);
    setLead(l.data);
    if (canPickCatalog) {
      try {
        const [productsRes, ralRes] = await Promise.all([
          api<{ data: OpsProduct[] }>('/public/products'),
          api<{ data: RalColor[] }>('/catalog/ral-colors'),
        ]);
        setProducts(Array.isArray(productsRes.data) ? productsRes.data : []);
        setRalColors(Array.isArray(ralRes.data) ? ralRes.data : []);
      } catch {
        setProducts([]);
        setRalColors([]);
      }
    } else {
      setProducts([]);
      setRalColors([]);
    }
    setWin((current) => winFromLead(l.data, current));
  }

  useEffect(() => {
    setLead(null);
    setEditing(false);
    setDraft(null);
    load().catch((error) => toast.error(error.message || 'Failed to load lead'));
  }, [id, canPickCatalog]);

  function startEditing() {
    if (!canUpdateLead || !lead) return;
    setDraft(draftFromLead(lead));
    setEditing(true);
  }

  function cancelEditing() {
    setEditing(false);
    setDraft(null);
  }

  function applyDraftProduct(slug: string) {
    const product = products.find((p) => p.slug === slug);
    const price = listPriceForProduct(product);
    setDraft((current) => {
      if (!current) return current;
      return {
        ...current,
        boxTypeCode: product?.model || product?.slug || '',
        productSlug: slug,
        ...(price != null ? { amount: String(price) } : {}),
        ...(current.paymentType === 'deposit' && price != null
          ? { depositAmount: defaultDepositAmount(price) }
          : {}),
      };
    });
  }

  async function saveLeadEdit(event?: FormEvent) {
    event?.preventDefault();
    if (!canUpdateLead || !draft || saving) return;
    const name = draft.name.trim();
    if (!name) {
      toast.error('Full name is required');
      return;
    }
    if (!isValidUsPhone(draft.phone)) {
      toast.error(US_PHONE_HINT);
      return;
    }
    if (draft.zip.trim() && !isValidZip(draft.zip)) {
      toast.error('Enter a 5-digit ZIP code or leave it blank');
      return;
    }
    const email = draft.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Enter a valid email or leave it blank');
      return;
    }
    setSaving(true);
    try {
      const amountValue = draft.amount.trim() === '' ? undefined : Number(draft.amount);
      if (amountValue !== undefined && (!Number.isFinite(amountValue) || amountValue < 0)) {
        toast.error('Enter a valid amount');
        setSaving(false);
        return;
      }
      let depositValue: number | null | undefined;
      if (draft.paymentType === 'deposit') {
        depositValue = Number(draft.depositAmount);
        if (!Number.isFinite(depositValue) || depositValue <= 0) {
          toast.error('Enter a deposit amount');
          setSaving(false);
          return;
        }
        if (amountValue != null && depositValue >= amountValue) {
          toast.error('Deposit must be less than the total amount');
          setSaving(false);
          return;
        }
      } else if (draft.paymentType === 'full') {
        depositValue = null;
      }
      const productSlug = draft.productSlug.trim() || undefined;
      await api(`/leads/${id}`, {
        method: 'PATCH',
        json: {
          name,
          email: email || undefined,
          phone: normalizeUsPhone(draft.phone),
          source: draft.source,
          notes: draft.notes.trim() || undefined,
          addressLine: draft.addressLine.trim() || undefined,
          addressLine2: draft.addressLine2.trim() || undefined,
          city: draft.city.trim() || undefined,
          state: draft.state || undefined,
          zip: draft.zip.trim() || undefined,
          mapsPin: draft.mapsPin.url?.trim()
            ? {
                lat: draft.mapsPin.lat,
                lng: draft.mapsPin.lng,
                url: draft.mapsPin.url.trim(),
              }
            : undefined,
          productSlug,
          boxColorRal: draft.boxColorRal.trim() || undefined,
          doorColorRal: draft.doorColorRal.trim() || undefined,
          paintType: draft.paintType || undefined,
          amount: amountValue,
          paymentType: draft.paymentType || undefined,
          depositAmount: depositValue,
        },
      });
      toast.success('Lead updated');
      setEditing(false);
      setDraft(null);
      await load();
    } catch (error: any) {
      toast.error(error.message || 'Could not update lead');
    } finally {
      setSaving(false);
    }
  }

  const ralOptions = useMemo(
    () =>
      ralColors
        .slice()
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
        .map((color) => ({
          value: color.code,
          label: `${color.code} — ${color.name}`,
          hex: color.hex as string | undefined,
        })),
    [ralColors]
  );

  function openConversion() {
    if (!lead) return;
    setWin((current) => winFromLead(lead, current));
    setTab('convert');
  }

  function applyProduct(slug: string) {
    const product = products.find((p) => p.slug === slug);
    const price = listPriceForProduct(product);
    setWin((current) => {
      const amount = price ?? current.amount;
      return {
        ...current,
        boxTypeCode: product?.model || product?.slug || '',
        productSlug: slug,
        amount,
        depositAmount:
          current.paymentType === 'deposit'
            ? Math.round(Number(amount || 0) * 0.3)
            : current.depositAmount,
      };
    });
  }

  async function setStage(stage: string) {
    if (stage === 'confirmed' || stage === lead.stage || !canUpdateLead || updatingStage) return;
    setUpdatingStage(true);
    try {
      await api(`/leads/${id}`, {
        method: 'PATCH',
        json:
          stage === 'lost'
            ? {
                stage,
                lostReason: 'Not proceeding',
                followUpAt: new Date(Date.now() + 30 * 86400000).toISOString(),
              }
            : { stage },
      });
      toast.success(`Lead status changed to ${stageLabel(stage)}`);
      await load();
    } catch (error: any) {
      toast.error(error.message || 'Could not update status');
    } finally {
      setUpdatingStage(false);
    }
  }

  async function convert(event: FormEvent) {
    event.preventDefault();
    if (!canUpdateLead || converting) return;
    if (!win.customer.name.trim()) {
      toast.error('Customer name is required');
      return;
    }
    if (!isValidUsPhone(win.customer.phone)) {
      toast.error(US_PHONE_HINT);
      return;
    }
    const email = win.customer.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Enter a valid email or leave it blank');
      return;
    }
    if (!win.customer.addressLine.trim()) {
      toast.error('Street address is required');
      return;
    }
    if (!win.customer.city.trim()) {
      toast.error('City is required');
      return;
    }
    if (!win.customer.state) {
      toast.error('Select a US state');
      return;
    }
    if (!isValidZip(win.customer.zip)) {
      toast.error('Enter a 5-digit ZIP code');
      return;
    }
    const shipmentFee = win.shipmentFee.trim() === '' ? undefined : Number(win.shipmentFee);
    if (shipmentFee !== undefined && (!Number.isFinite(shipmentFee) || shipmentFee < 0)) {
      toast.error('Enter a valid shipping fee');
      return;
    }
    const taxRate = win.taxRate.trim() === '' ? undefined : Number(win.taxRate);
    if (taxRate !== undefined && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 20)) {
      toast.error('Sales tax must be between 0% and 20%');
      return;
    }
    const productSlug = win.productSlug.trim();
    if (!productSlug || !products.some((p) => p.slug === productSlug)) {
      toast.error('Select a product before converting');
      return;
    }
    if (!win.boxColorRal.trim()) {
      toast.error('Select a box / shell RAL colour');
      return;
    }
    if (win.paymentType === 'deposit') {
      if (!(Number(win.depositAmount) > 0)) {
        toast.error('Enter a deposit amount');
        return;
      }
      if (Number(win.depositAmount) >= Number(win.amount || 0)) {
        toast.error('Deposit must be less than the product price');
        return;
      }
    }
    setConverting(true);
    try {
      const pinUrl = win.customer.mapsPin?.url?.trim() || '';
      // Matches winLeadSchema in apps/api/src/modules/Leads/lead.validator.ts
      const payload = {
        customer: {
          type: win.customer.type === 'company' ? 'company' : 'individual',
          name: win.customer.name.trim(),
          email: email || undefined,
          phone: normalizeUsPhone(win.customer.phone)!,
          companyName:
            win.customer.type === 'company' ? win.customer.companyName.trim() || undefined : undefined,
          addressLine: win.customer.addressLine.trim(),
          addressLine2: win.customer.addressLine2.trim() || undefined,
          city: win.customer.city.trim(),
          state: win.customer.state,
          zip: win.customer.zip.trim(),
          mapsPin: pinUrl
            ? {
                lat: win.customer.mapsPin.lat,
                lng: win.customer.mapsPin.lng,
                url: pinUrl,
              }
            : undefined,
        },
        productSlug,
        boxColorRal: win.boxColorRal,
        doorColorRal: win.doorColorRal,
        paintType: win.paintType,
        amount: Number(win.amount),
        paymentType: win.paymentType,
        depositAmount: win.paymentType === 'deposit' ? Number(win.depositAmount) : undefined,
        shipmentFee,
        taxRate,
        paymentStatus: win.paymentStatus,
        notes: win.notes.trim() || undefined,
      };
      const result = await api<{ data: { job: any } }>(`/leads/${id}/win`, {
        method: 'POST',
        json: payload,
      });
      toast.success(`Converted. Job ${result.data.job.jobNumber} created.`);
      await load();
      setTab('overview');
    } catch (error: any) {
      toast.error(error.message || 'Conversion failed');
    } finally {
      setConverting(false);
    }
  }

  async function updateLinkedPayment(paymentStatus: string) {
    if (!canUpdateLead || paymentBusy) return;
    setPaymentBusy(true);
    try {
      const result = await api<{ data: { job: any } }>(`/leads/${id}/payment`, {
        method: 'PATCH',
        json: { paymentStatus },
      });
      toast.success(
        result.data.job?.status === 'order_confirmed' &&
          (paymentStatus === 'paid' || paymentStatus === 'partial')
          ? 'Payment updated — order confirmed'
          : 'Payment status updated'
      );
      await load();
    } catch (error: any) {
      toast.error(error.message || 'Could not update payment');
    } finally {
      setPaymentBusy(false);
    }
  }

  if (!lead) return <LeadDetailSkeleton />;

  const fieldDisabled = !canUpdateLead || converting;
  const owner = lead.ownerId && typeof lead.ownerId === 'object' ? lead.ownerId : null;
  const creator = lead.createdBy && typeof lead.createdBy === 'object' ? lead.createdBy : null;
  const customerId = relatedId(lead.customerId);
  const jobId = relatedId(lead.jobId);
  const selectedProduct = products.find((p) => p.slug === lead.productSlug);
  const location = locationFromLead(lead);
  const savedPin = rawMapsPin(lead);
  const mapsUrl = googleMapsLinkFromLocation({
    url: savedPin?.url,
    lat: savedPin?.lat,
    lng: savedPin?.lng,
    address: [
      location.addressLine,
      location.addressLine2,
      location.city,
      [location.state, location.zip].filter(Boolean).join(' '),
    ]
      .filter(Boolean)
      .join(', '),
  });
  const hasLocationDetails = Boolean(
    location.addressLine ||
      location.addressLine2 ||
      location.city ||
      location.state ||
      location.zip ||
      savedPin
  );
  const updatedAt = lead.updatedAt
    ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(lead.updatedAt))
    : 'Not available';

  return (
    <main className="lead-page">
      <Link className="lead-back-link" to="/leads">
        <Icon name="arrow" /> Back to leads
      </Link>

      <header className="lead-page-header">
        <div className="lead-avatar" aria-hidden="true">{lead.name?.charAt(0)?.toUpperCase() || 'L'}</div>
        <div className="lead-title-block">
          <div className="lead-heading-row">
            <h1>{lead.name}</h1>
            <span className={`lead-status-badge is-${lead.stage}`}>
              <span className="lead-status-dot" /> {lead.stage}
            </span>
          </div>
          <p>Lead record · Last updated {updatedAt}</p>
        </div>
        {lead.jobId && (
          <Link className="lead-primary-action" to={`/jobs/${lead.jobId._id || lead.jobId}`}>
            <Icon name="briefcase" /> Open related job
          </Link>
        )}
      </header>

      <section className="lead-stat-grid" aria-label="Lead summary">
        <article className="lead-stat-card">
          <span className="lead-stat-icon"><Icon name="mail" /></span>
          <div><span>Email</span><strong>{lead.email || 'Not provided'}</strong></div>
        </article>
        <article className="lead-stat-card">
          <span className="lead-stat-icon"><Icon name="phone" /></span>
          <div><span>Phone</span><strong>{lead.phone ? formatUsPhoneDisplay(lead.phone) : 'Not provided'}</strong></div>
        </article>
        <article className="lead-stat-card">
          <span className="lead-stat-icon"><Icon name="globe" /></span>
          <div><span>Lead source</span><strong>{lead.source ? sourceLabel(lead.source) : 'Not provided'}</strong></div>
        </article>
        <article className="lead-stat-card">
          <span className="lead-stat-icon"><Icon name="user" /></span>
          <div><span>Owner</span><strong>{owner?.name || owner?.email || 'Unassigned'}</strong></div>
        </article>
      </section>

      <LeadStatusSelector
        currentStage={lead.stage}
        canUpdate={canUpdateLead && !updatingStage}
        onChange={setStage}
      />

      <div className="lead-tabs" role="tablist" aria-label="Lead sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'overview'}
          className={tab === 'overview' ? 'is-active' : ''}
          onClick={() => setTab('overview')}
        >
          Overview
        </button>
        {lead.stage !== 'confirmed' && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'convert'}
            className={tab === 'convert' ? 'is-active' : ''}
            onClick={openConversion}
          >
            Convert to job
          </button>
        )}
      </div>

      {tab === 'overview' || lead.stage === 'confirmed' ? (
        <section className="lead-overview-grid" role="tabpanel">
          <article className={`lead-panel${editing ? ' is-editing' : ''}`}>
            <div className="lead-panel-heading">
              <div>
                <span className="lead-eyebrow">{editing ? 'Editing' : 'Complete record'}</span>
                <h2>Lead information</h2>
                {!editing && <p className="lead-panel-heading-note">All information currently available for this lead.</p>}
              </div>
              {canUpdateLead && (
                <div className="lead-panel-actions">
                  {editing ? (
                    <>
                      <button
                        type="button"
                        className="lead-secondary-action"
                        onClick={cancelEditing}
                        disabled={saving}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="lead-primary-action"
                        onClick={() => saveLeadEdit()}
                        disabled={saving}
                      >
                        {saving ? <><span className="lead-spinner" /> Saving…</> : 'Save changes'}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="lead-secondary-action" onClick={startEditing}>
                      Update lead
                    </button>
                  )}
                </div>
              )}
            </div>
            <div className="lead-detail-sections">
              <section className="lead-detail-section" aria-labelledby="lead-contact-heading">
                <div className="lead-detail-section-heading">
                  <span className="lead-detail-section-number">01</span>
                  <div><h3 id="lead-contact-heading">Contact details</h3><p>Primary customer contact information</p></div>
                </div>
                <dl className="lead-detail-list">
                  <div>
                    <dt>Full name</dt>
                    <dd>
                      {editing && draft ? (
                        <input
                          className="lead-inline-input"
                          required
                          autoFocus
                          disabled={saving}
                          value={draft.name}
                          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                        />
                      ) : (
                        lead.name || 'Not provided'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Email address</dt>
                    <dd>
                      {editing && draft ? (
                        <input
                          className="lead-inline-input"
                          type="email"
                          disabled={saving}
                          value={draft.email}
                          onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                          placeholder="Optional"
                        />
                      ) : lead.email ? (
                        <a href={`mailto:${lead.email}`}>{lead.email}</a>
                      ) : (
                        'Not provided'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Phone number *</dt>
                    <dd>
                      {editing && draft ? (
                        <PhoneInput
                          className="lead-inline-input"
                          required
                          disabled={saving}
                          value={draft.phone}
                          onChange={(phone) => setDraft({ ...draft, phone })}
                          placeholder={US_PHONE_PLACEHOLDER}
                        />
                      ) : lead.phone ? (
                        <a href={`tel:${normalizeUsPhone(lead.phone) || lead.phone}`}>
                          {formatUsPhoneDisplay(lead.phone)}
                        </a>
                      ) : (
                        'Not provided'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Lead source</dt>
                    <dd>
                      {editing && draft ? (
                        <select
                          className="lead-inline-input"
                          disabled={saving}
                          value={draft.source}
                          onChange={(event) => setDraft({ ...draft, source: event.target.value })}
                          aria-label="Lead source"
                        >
                          {LEAD_SOURCES.map((source) => (
                            <option key={source} value={source}>
                              {sourceLabel(source)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        lead.source ? sourceLabel(lead.source) : 'Not provided'
                      )}
                    </dd>
                  </div>
                  <div className="is-wide lead-detail-notes">
                    <dt>Notes</dt>
                    <dd>
                      {editing && draft ? (
                        <textarea
                          className="lead-inline-input"
                          rows={3}
                          disabled={saving}
                          value={draft.notes}
                          onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                          placeholder="Optional context for the team"
                        />
                      ) : (
                        lead.notes || 'No notes have been added to this lead.'
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="lead-detail-section" aria-labelledby="lead-location-heading">
                <div className="lead-detail-section-heading">
                  <span className="lead-detail-section-number">02</span>
                  <div>
                    <h3 id="lead-location-heading">Location</h3>
                    <p>Delivery address and map pin</p>
                  </div>
                  {mapsUrl ? <CopyMapsLink url={mapsUrl} /> : null}
                </div>
                {editing && draft ? (
                  <div className="lead-detail-location-edit">
                    <LocationMapPicker
                      value={draft.mapsPin}
                      disabled={saving}
                      onChange={(next) =>
                        setDraft((current) =>
                          current
                            ? {
                                ...current,
                                mapsPin: {
                                  lat: next.mapsPin.lat,
                                  lng: next.mapsPin.lng,
                                  url: next.mapsPin.url?.trim() || '',
                                },
                                addressLine: next.addressLine || current.addressLine,
                                city: next.city || current.city,
                                state: next.state || current.state,
                                zip: next.zip || current.zip,
                              }
                            : current
                        )
                      }
                    />
                    <dl className="lead-detail-list">
                      <div>
                        <dt>Street address</dt>
                        <dd>
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.addressLine}
                            onChange={(event) => setDraft({ ...draft, addressLine: event.target.value })}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>Address line 2</dt>
                        <dd>
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.addressLine2}
                            onChange={(event) => setDraft({ ...draft, addressLine2: event.target.value })}
                            placeholder="Apt, suite, unit (optional)"
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>City</dt>
                        <dd>
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.city}
                            onChange={(event) => setDraft({ ...draft, city: event.target.value })}
                          />
                        </dd>
                      </div>
                      <div>
                        <dt>State</dt>
                        <dd>
                          <select
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.state}
                            onChange={(event) => setDraft({ ...draft, state: event.target.value })}
                            aria-label="State"
                          >
                            <option value="">Not selected</option>
                            {US_STATES.map((s) => (
                              <option key={s.code} value={s.code}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                        </dd>
                      </div>
                      <div>
                        <dt>ZIP</dt>
                        <dd>
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.zip}
                            onChange={(event) => setDraft({ ...draft, zip: event.target.value })}
                            inputMode="numeric"
                            placeholder="12345"
                            maxLength={10}
                          />
                        </dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <dl className="lead-detail-list">
                    <div><dt>City</dt><dd>{location.city || 'Not provided'}</dd></div>
                    <div>
                      <dt>State</dt>
                      <dd>{location.state ? findUsState(location.state)?.name || location.state : 'Not provided'}</dd>
                    </div>
                    <div><dt>ZIP</dt><dd>{location.zip || 'Not provided'}</dd></div>
                    <div>
                      <dt>Map pin</dt>
                      <dd>
                        {savedPin ? (
                          <span className="lead-maps-pin">
                            <a
                              href={
                                savedPin.url ||
                                `https://www.google.com/maps?q=${savedPin.lat},${savedPin.lng}`
                              }
                              target="_blank"
                              rel="noreferrer"
                            >
                              {savedPin.lat.toFixed(5)}, {savedPin.lng.toFixed(5)}
                            </a>
                            {mapsUrl ? <CopyMapsLink url={mapsUrl} /> : null}
                          </span>
                        ) : mapsUrl ? (
                          <CopyMapsLink url={mapsUrl} />
                        ) : (
                          'Not provided'
                        )}
                      </dd>
                    </div>
                    <div className="is-wide">
                      <dt>Street address</dt>
                      <dd>
                        {location.addressLine || 'No address has been added to this lead.'}
                        {location.addressLine2 ? <small>{location.addressLine2}</small> : null}
                      </dd>
                    </div>
                  </dl>
                )}
              </section>

              <section className="lead-detail-section" aria-labelledby="lead-deal-heading">
                <div className="lead-detail-section-heading">
                  <span className="lead-detail-section-number">03</span>
                  <div><h3 id="lead-deal-heading">Deal and product</h3><p>Requested product and commercial details</p></div>
                </div>
                <dl className="lead-detail-list">
                  <div>
                    <dt>Product</dt>
                    <dd>
                      {editing && draft ? (
                        <select
                          className="lead-inline-input"
                          disabled={saving}
                          value={draft.productSlug}
                          onChange={(event) => applyDraftProduct(event.target.value)}
                          aria-label="Product"
                        >
                          <option value="">
                            {products.length ? 'Not selected' : 'No active products — add one in Products'}
                          </option>
                          {products.map((product) => (
                            <option key={product.slug} value={product.slug}>
                              {productLabel(product)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <>
                          {selectedProduct?.name || lead.boxTypeCode || 'Not provided'}
                          {selectedProduct?.name && lead.boxTypeCode ? (
                            <small>{lead.boxTypeCode}</small>
                          ) : null}
                        </>
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Box / shell color</dt>
                    <dd>
                      {editing && draft ? (
                        canPickCatalog && ralOptions.length ? (
                          <Typeahead
                            options={ralOptions}
                            value={draft.boxColorRal}
                            onChange={(boxColorRal) => setDraft({ ...draft, boxColorRal })}
                            placeholder="Search RAL code or name…"
                            disabled={saving}
                          />
                        ) : (
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.boxColorRal}
                            onChange={(event) => setDraft({ ...draft, boxColorRal: event.target.value })}
                            placeholder="RAL code"
                          />
                        )
                      ) : (
                        lead.boxColorRal
                          ? formatRalLabel(lead.boxColorRal, ralColors)
                          : 'Not provided'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Door color</dt>
                    <dd>
                      {editing && draft ? (
                        canPickCatalog && ralOptions.length ? (
                          <Typeahead
                            options={ralOptions}
                            value={draft.doorColorRal}
                            onChange={(doorColorRal) => setDraft({ ...draft, doorColorRal })}
                            placeholder="Search RAL code or name…"
                            disabled={saving}
                          />
                        ) : (
                          <input
                            className="lead-inline-input"
                            disabled={saving}
                            value={draft.doorColorRal}
                            onChange={(event) => setDraft({ ...draft, doorColorRal: event.target.value })}
                            placeholder="RAL code"
                          />
                        )
                      ) : (
                        lead.doorColorRal
                          ? formatRalLabel(lead.doorColorRal, ralColors)
                          : 'Not provided'
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Paint finish</dt>
                    <dd>
                      {editing && draft ? (
                        <select
                          className="lead-inline-input"
                          disabled={saving}
                          value={draft.paintType}
                          onChange={(event) =>
                            setDraft({
                              ...draft,
                              paintType: event.target.value as LeadEditDraft['paintType'],
                            })
                          }
                          aria-label="Paint finish"
                        >
                          <option value="">Not selected</option>
                          {PAINT_TYPES.map((paint) => (
                            <option key={paint} value={paint}>
                              {formatDetailLabel(paint)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        formatDetailLabel(lead.paintType)
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      {editing && draft?.paymentType === 'deposit'
                        ? 'Total amount'
                        : !editing && lead.paymentType === 'deposit'
                          ? 'Total amount'
                          : 'Estimated amount'}
                    </dt>
                    <dd>
                      {editing && draft ? (
                        <input
                          className="lead-inline-input"
                          type="number"
                          min="0"
                          step="0.01"
                          disabled={saving}
                          value={draft.amount}
                          onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                          placeholder="USD"
                        />
                      ) : lead.amount == null ? (
                        'Not provided'
                      ) : (
                        formatMoney(lead.amount)
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Payment type</dt>
                    <dd>
                      {editing && draft ? (
                        <select
                          className="lead-inline-input"
                          disabled={saving}
                          value={draft.paymentType}
                          onChange={(event) => {
                            const paymentType = event.target.value as LeadEditDraft['paymentType'];
                            setDraft({
                              ...draft,
                              paymentType,
                              depositAmount:
                                paymentType === 'deposit'
                                  ? draft.depositAmount || defaultDepositAmount(draft.amount)
                                  : draft.depositAmount,
                            });
                          }}
                          aria-label="Payment type"
                        >
                          <option value="">Not selected</option>
                          {PAYMENT_TYPES.map((payment) => (
                            <option key={payment} value={payment}>
                              {formatDetailLabel(payment)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        formatDetailLabel(lead.paymentType)
                      )}
                    </dd>
                  </div>
                  {(editing && draft?.paymentType === 'deposit') ||
                  (!editing && lead.paymentType === 'deposit') ? (
                    <>
                      <div>
                        <dt>Deposit amount</dt>
                        <dd>
                          {editing && draft ? (
                            <input
                              className="lead-inline-input"
                              type="number"
                              min="0"
                              step="0.01"
                              disabled={saving}
                              value={draft.depositAmount}
                              onChange={(event) =>
                                setDraft({ ...draft, depositAmount: event.target.value })
                              }
                              placeholder="USD"
                            />
                          ) : leadDepositAmount(lead) == null ? (
                            'Not provided'
                          ) : (
                            formatMoney(leadDepositAmount(lead))
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>Pending</dt>
                        <dd>
                          {editing && draft
                            ? formatMoney(pendingAmount(draft.amount, draft.depositAmount))
                            : formatMoney(
                                pendingAmount(
                                  lead.amount,
                                  leadDepositAmount(lead) ?? 0,
                                  lead.jobId?.paymentStatus
                                )
                              )}
                        </dd>
                      </div>
                    </>
                  ) : null}
                </dl>
              </section>

              <section className="lead-detail-section" aria-labelledby="lead-ownership-heading">
                <div className="lead-detail-section-heading">
                  <span className="lead-detail-section-number">04</span>
                  <div><h3 id="lead-ownership-heading">Ownership and timeline</h3><p>Responsibility, status, and key dates</p></div>
                </div>
                <dl className="lead-detail-list">
                  <div><dt>Lead owner</dt><dd>{owner?.name || owner?.email || 'Unassigned'}{owner?.name && owner?.email ? <small>{owner.email}</small> : null}</dd></div>
                  <div><dt>Current stage</dt><dd>{stageLabel(lead.stage)}</dd></div>
                  <div><dt>Follow-up date</dt><dd>{formatDetailDate(lead.followUpAt, true)}</dd></div>
                  <div><dt>Created on</dt><dd>{formatDetailDate(lead.createdAt, true)}</dd></div>
                  <div><dt>Last updated</dt><dd>{formatDetailDate(lead.updatedAt, true)}</dd></div>
                  <div><dt>Created by</dt><dd>{creator?.name || creator?.email || 'Not available'}{creator?.name && creator?.email ? <small>{creator.email}</small> : null}</dd></div>
                </dl>
              </section>

              <section className="lead-detail-section" aria-labelledby="lead-outcome-heading">
                <div className="lead-detail-section-heading">
                  <span className="lead-detail-section-number">05</span>
                  <div><h3 id="lead-outcome-heading">Outcome and records</h3><p>Lead outcome and connected operational records</p></div>
                </div>
                <dl className="lead-detail-list">
                  <div className={lead.lostReason ? 'is-wide' : undefined}>
                    <dt>Lost reason</dt>
                    <dd>{lead.lostReason || (lead.stage === 'lost' ? 'No reason recorded' : 'Not applicable')}</dd>
                  </div>
                  <div>
                    <dt>Customer record</dt>
                    <dd>{customerId ? lead.customerId?.name || `Linked customer · ${customerId}` : 'Not created'}</dd>
                  </div>
                  <div>
                    <dt>Related job</dt>
                    <dd>
                      {jobId ? <Link to={`/jobs/${jobId}`}>{lead.jobId?.jobNumber || 'Open related job'}</Link> : 'Not created'}
                    </dd>
                  </div>
                  <div className="is-wide"><dt>Lead record ID</dt><dd className="lead-record-id">{lead._id}</dd></div>
                </dl>
              </section>
            </div>
          </article>
          <aside className="lead-panel lead-next-step">
            <span className="lead-eyebrow">Next step</span>
            <h2>{lead.stage === 'confirmed' ? 'Lead confirmed' : 'Ready to close this deal?'}</h2>
            <p>
              {lead.stage === 'confirmed'
                ? 'This lead has been converted successfully. Continue managing delivery from the related job.'
                : 'Review the customer and product details, then convert this lead into an active job.'}
            </p>
            {lead.stage === 'confirmed' && lead.jobId ? (
              <>
                <Field label="Job payment status">
                  <select
                    disabled={!canUpdateLead || paymentBusy}
                    value={lead.jobId?.paymentStatus || 'pending'}
                    onChange={(event) => updateLinkedPayment(event.target.value)}
                  >
                    <option value="pending">Unpaid</option>
                    <option value="partial">Partial</option>
                    <option value="paid">Paid</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </Field>
                <Link className="lead-primary-action is-full" to={`/jobs/${lead.jobId._id || lead.jobId}`}>
                  <Icon name="briefcase" /> Open related job
                </Link>
              </>
            ) : (
              <button className="lead-primary-action is-full" type="button" onClick={openConversion}>
                Continue to conversion
              </button>
            )}
          </aside>
        </section>
      ) : (
        <form className="lead-conversion-layout" onSubmit={convert} role="tabpanel">
          <div className="lead-form-sections">
            <section className="lead-panel">
              <div className="lead-panel-heading">
                <div><span className="lead-eyebrow">Step 1</span><h2>Customer details</h2></div>
                <p>Confirm who this job is for.</p>
              </div>
              <div className="lead-form-grid">
                <Field label="Customer name"><input required disabled={fieldDisabled} value={win.customer.name} onChange={(event) => setWin({ ...win, customer: { ...win.customer, name: event.target.value } })} /></Field>
                <Field label="Phone number">
                  <PhoneInput
                    required
                    disabled={fieldDisabled}
                    value={win.customer.phone}
                    onChange={(phone) => setWin({ ...win, customer: { ...win.customer, phone } })}
                    placeholder={US_PHONE_PLACEHOLDER}
                  />
                </Field>
                <Field label="Email address" hint="Optional">
                  <input
                    type="email"
                    disabled={fieldDisabled}
                    value={win.customer.email}
                    onChange={(event) => setWin({ ...win, customer: { ...win.customer, email: event.target.value } })}
                    placeholder="Optional"
                  />
                </Field>
                <Field label="Customer type">
                  <select disabled={fieldDisabled} value={win.customer.type} onChange={(event) => setWin({ ...win, customer: { ...win.customer, type: event.target.value } })}>
                    <option value="individual">Individual</option><option value="company">Company</option>
                  </select>
                </Field>
                {win.customer.type === 'company' && <Field label="Company name"><input disabled={fieldDisabled} value={win.customer.companyName} onChange={(event) => setWin({ ...win, customer: { ...win.customer, companyName: event.target.value } })} /></Field>}
                <div className="lead-form-wide">
                  <Field label="Notes" hint="Optional">
                    <textarea
                      rows={3}
                      disabled={fieldDisabled}
                      value={win.notes}
                      onChange={(event) => setWin({ ...win, notes: event.target.value })}
                      placeholder="Context for the ops team"
                    />
                  </Field>
                </div>
              </div>
            </section>

            <section className="lead-panel">
              <div className="lead-panel-heading">
                <div><span className="lead-eyebrow">Step 2</span><h2>Location</h2></div>
                <p>Add the delivery address and pin it on the map.</p>
              </div>
              <div className="lead-form-grid">
                <LocationMapPicker
                  value={win.customer.mapsPin}
                  disabled={fieldDisabled}
                  onChange={(next) =>
                    setWin((current) => ({
                      ...current,
                      customer: {
                        ...current.customer,
                        mapsPin: {
                          lat: next.mapsPin.lat,
                          lng: next.mapsPin.lng,
                          url: next.mapsPin.url?.trim() || '',
                        },
                        addressLine: next.addressLine || current.customer.addressLine,
                        city: next.city || current.customer.city,
                        state: next.state || current.customer.state,
                        zip: next.zip || current.customer.zip,
                      },
                    }))
                  }
                />
                <Field label="Street address *" hint="Filled from the map; you can edit it">
                  <input
                    required
                    disabled={fieldDisabled}
                    value={win.customer.addressLine}
                    onChange={(event) =>
                      setWin({
                        ...win,
                        customer: { ...win.customer, addressLine: event.target.value },
                      })
                    }
                  />
                </Field>
                <Field label="Address line 2" hint="Apt, suite, unit (optional)">
                  <input
                    disabled={fieldDisabled}
                    value={win.customer.addressLine2}
                    onChange={(event) =>
                      setWin({ ...win, customer: { ...win.customer, addressLine2: event.target.value } })
                    }
                  />
                </Field>
                <Field label="City *"><input required disabled={fieldDisabled} value={win.customer.city} onChange={(event) => setWin({ ...win, customer: { ...win.customer, city: event.target.value } })} /></Field>
                <Field label="State *" hint="Sets the customer time zone and default sales tax">
                  <select
                    required
                    disabled={fieldDisabled}
                    value={win.customer.state}
                    onChange={(event) =>
                      setWin({ ...win, customer: { ...win.customer, state: event.target.value } })
                    }
                  >
                    <option value="">Select…</option>
                    {US_STATES.map((s) => (
                      <option key={s.code} value={s.code}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="ZIP *">
                  <input
                    required
                    disabled={fieldDisabled}
                    value={win.customer.zip}
                    onChange={(event) =>
                      setWin({ ...win, customer: { ...win.customer, zip: event.target.value } })
                    }
                    inputMode="numeric"
                    placeholder="12345"
                    maxLength={10}
                  />
                </Field>
              </div>
            </section>

            <section className="lead-panel">
              <div className="lead-panel-heading">
                <div><span className="lead-eyebrow">Step 3</span><h2>Product configuration</h2></div>
                <p>Choose the box and its finish.</p>
              </div>
              <div className="lead-form-grid">
                <Field label="Product">
                  <select
                    disabled={fieldDisabled}
                    value={win.productSlug}
                    onChange={(event) => applyProduct(event.target.value)}
                  >
                    <option value="">
                      {products.length ? 'Not selected' : 'No active products — add one in Products'}
                    </option>
                    {products.map((product) => (
                      <option key={product.slug} value={product.slug}>
                        {productLabel(product)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Box / shell color (RAL)">
                  {canPickCatalog && ralOptions.length ? (
                    <Typeahead
                      options={ralOptions}
                      value={win.boxColorRal}
                      onChange={(boxColorRal) => setWin({ ...win, boxColorRal })}
                      placeholder="Search RAL code or name…"
                      disabled={fieldDisabled}
                    />
                  ) : (
                    <input
                      disabled={fieldDisabled}
                      value={win.boxColorRal}
                      onChange={(event) => setWin({ ...win, boxColorRal: event.target.value })}
                    />
                  )}
                </Field>
                <Field label="Door color (RAL)">
                  {canPickCatalog && ralOptions.length ? <Typeahead options={ralOptions} value={win.doorColorRal} onChange={(doorColorRal) => setWin({ ...win, doorColorRal })} placeholder="Search RAL code or name…" disabled={fieldDisabled} /> : <input disabled={fieldDisabled} value={win.doorColorRal} onChange={(event) => setWin({ ...win, doorColorRal: event.target.value })} />}
                </Field>
                <Field label="Paint finish">
                  <select disabled={fieldDisabled} value={win.paintType} onChange={(event) => setWin({ ...win, paintType: event.target.value as 'glossy' | 'matt' })}>
                    <option value="matt">Matt</option><option value="glossy">Glossy</option>
                  </select>
                </Field>
              </div>
            </section>

            <section className="lead-panel">
              <div className="lead-panel-heading">
                <div><span className="lead-eyebrow">Step 4</span><h2>Commercial details</h2></div>
                <p>Confirm the agreed value and payment arrangement.</p>
              </div>
              <div className="lead-form-grid">
                <Field
                  label="Product price (USD)"
                  hint="Auto-filled from the selected product — you can adjust"
                >
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    disabled={fieldDisabled}
                    value={win.amount || ''}
                    onChange={(event) => setWin({ ...win, amount: Number(event.target.value) })}
                  />
                </Field>
                <Field label="Shipping (USD)" hint="Optional">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    disabled={fieldDisabled}
                    value={win.shipmentFee}
                    onChange={(event) => setWin({ ...win, shipmentFee: event.target.value })}
                  />
                </Field>
                <Field
                  label={`Sales tax %${stateRate != null && win.customer.state ? ` (${win.customer.state} default ${stateRate}%)` : ''}`}
                  hint="Defaults from the delivery state — you can override"
                >
                  <input
                    type="number"
                    min="0"
                    max="20"
                    step="0.001"
                    disabled={fieldDisabled}
                    value={win.taxRate}
                    onChange={(event) => {
                      setRateTouched(true);
                      setWin({ ...win, taxRate: event.target.value });
                    }}
                  />
                </Field>
                <Field label="Payment type">
                  <select
                    disabled={fieldDisabled}
                    value={win.paymentType}
                    onChange={(event) => {
                      const paymentType = event.target.value as 'full' | 'deposit';
                      setWin({
                        ...win,
                        paymentType,
                        depositAmount:
                          paymentType === 'deposit'
                            ? win.depositAmount || Math.round(Number(win.amount || 0) * 0.3)
                            : win.depositAmount,
                      });
                    }}
                  >
                    <option value="full">Full payment</option>
                    <option value="deposit">Deposit</option>
                  </select>
                </Field>
                {win.paymentType === 'deposit' && (
                  <>
                    <Field label="Deposit amount (USD)">
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        disabled={fieldDisabled}
                        value={win.depositAmount || ''}
                        onChange={(event) =>
                          setWin({ ...win, depositAmount: Number(event.target.value) })
                        }
                      />
                    </Field>
                    <Field label="Balance due (USD)" hint="Order total minus deposit — charged on the payment link">
                      <input
                        type="number"
                        readOnly
                        disabled
                        value={pendingAmount(winTotal, win.depositAmount) || ''}
                      />
                    </Field>
                  </>
                )}
                <Field label="Payment status">
                  <select
                    disabled={fieldDisabled}
                    value={win.paymentStatus}
                    onChange={(event) =>
                      setWin({
                        ...win,
                        paymentStatus: event.target.value as typeof win.paymentStatus,
                      })
                    }
                  >
                    <option value="pending">Unpaid</option>
                    <option value="partial">Partial</option>
                    <option value="paid">Paid</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </Field>
              </div>
            </section>
          </div>

          <aside className="lead-panel lead-conversion-summary">
            <span className="lead-eyebrow">Conversion summary</span>
            <h2>Create a new job</h2>
            <div className="lead-summary-person">
              <div className="lead-avatar is-small">{win.customer.name?.charAt(0)?.toUpperCase() || 'C'}</div>
              <div><strong>{win.customer.name || 'Customer name'}</strong><span>{win.customer.email || 'Email not provided'}</span></div>
            </div>
            <dl>
              <div><dt>Product</dt><dd>{products.find((p) => p.slug === win.productSlug)?.name || win.boxTypeCode || 'Not selected'}</dd></div>
              <div><dt>Box / shell color</dt><dd>{formatRalLabel(win.boxColorRal, ralColors)}</dd></div>
              <div><dt>Door color</dt><dd>{formatRalLabel(win.doorColorRal, ralColors)}</dd></div>
              <div><dt>Payment</dt><dd>{win.paymentType === 'full' ? 'Full payment' : 'Deposit'} · {win.paymentStatus === 'pending' ? 'unpaid' : win.paymentStatus}</dd></div>
              {win.customer.city || win.customer.state ? (
                <div>
                  <dt>Deliver to</dt>
                  <dd>
                    {[win.customer.city, [win.customer.state, win.customer.zip].filter(Boolean).join(' ')]
                      .filter(Boolean)
                      .join(', ')}
                  </dd>
                </div>
              ) : null}
              <div><dt>Subtotal</dt><dd>{formatUsd(winSubtotal)}</dd></div>
              <div><dt>Shipping</dt><dd>{formatUsd(winShipping)}</dd></div>
              <div><dt>Sales tax ({winRate}%)</dt><dd>{formatUsd(winTax)}</dd></div>
              <div><dt>Total</dt><dd><strong>{formatUsd(winTotal)}</strong></dd></div>
              {win.paymentType === 'deposit' ? (
                <>
                  <div><dt>Deposit</dt><dd>{formatUsd(Number(win.depositAmount || 0))}</dd></div>
                  <div><dt>Balance due</dt><dd>{formatUsd(pendingAmount(winTotal, win.depositAmount))}</dd></div>
                </>
              ) : null}
              {win.notes.trim() ? (
                <div className="is-wide">
                  <dt>Notes</dt>
                  <dd>{win.notes.trim()}</dd>
                </div>
              ) : null}
            </dl>
            <div className="lead-conversion-note"><Icon name="check" /><p>This action marks the lead as <strong>Won</strong> and creates a customer and job.</p></div>
            {canUpdateLead ? (
              <button className="lead-primary-action is-full" type="submit" disabled={converting}>
                {converting ? <><span className="lead-spinner" /> Creating job…</> : <><Icon name="briefcase" /> Mark confirmed & create job</>}
              </button>
            ) : <p className="lead-view-only">You have view-only access to this lead.</p>}
          </aside>
        </form>
      )}
    </main>
  );
}
