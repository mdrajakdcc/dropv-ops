import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PAINT_TYPES,
  US_STATES,
  formatUsd,
  isValidUsPhone,
  isValidZip,
  roundMoney,
  salesTaxAmount,
} from '@dropv-ops/shared';
import { api } from '../api';
import { toast } from '../components/Toast';
import { PhoneInput } from '../components/PhoneInput';
import { useRalCatalog } from '../hooks/useRalCatalog';

type PublicProduct = { _id?: string; slug: string; name: string; price?: number; discountPrice?: number };

const EMPTY = {
  name: '',
  email: '',
  phone: '',
  companyName: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  zip: '',
  productSlug: '',
  boxColorRal: '',
  doorColorRal: '',
  paintType: 'matt' as (typeof PAINT_TYPES)[number],
  amount: '',
  shipmentFee: '',
  taxRate: '',
  paymentType: 'full' as 'full' | 'deposit',
  depositAmount: '',
  paymentStatus: 'pending' as 'pending' | 'partial' | 'paid',
  notes: '',
};

/** Manual order entry: phone, showroom and email orders. Creates the job at Order Received. */
export function NewOrderPage() {
  const nav = useNavigate();
  const { ralCatalog } = useRalCatalog();
  const [f, setF] = useState(EMPTY);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [busy, setBusy] = useState(false);
  const [stateRate, setStateRate] = useState<number | null>(null);
  const [rateTouched, setRateTouched] = useState(false);
  const set = <K extends keyof typeof EMPTY>(k: K, v: (typeof EMPTY)[K]) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    api<{ data: PublicProduct[] }>('/public/products')
      .then((r) => setProducts(r.data || []))
      .catch(() => setProducts([]));
  }, []);

  // Default the tax rate from the admin sales-tax table for the delivery state
  useEffect(() => {
    if (!f.state) {
      setStateRate(null);
      return;
    }
    let cancelled = false;
    api<{ data: { rate: number } }>(`/sales-tax/${f.state}`)
      .then((r) => {
        if (cancelled) return;
        setStateRate(r.data.rate);
        if (!rateTouched) setF((p) => ({ ...p, taxRate: String(r.data.rate) }));
      })
      .catch(() => !cancelled && setStateRate(null));
    return () => {
      cancelled = true;
    };
  }, [f.state, rateTouched]);

  const amount = Number(f.amount) || 0;
  const shipping = Number(f.shipmentFee) || 0;
  const rate = Number(f.taxRate) || 0;
  const tax = salesTaxAmount(amount, rate);
  const total = roundMoney(amount + shipping + tax);

  const problems = useMemo(() => {
    const p: string[] = [];
    if (f.name.trim().length < 2) p.push('Customer name');
    if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) p.push('Valid email (or leave blank)');
    if (!isValidUsPhone(f.phone)) p.push('Valid US phone');
    if (!f.line1.trim() || !f.city.trim() || !f.state) p.push('Delivery address');
    if (!isValidZip(f.zip)) p.push('ZIP code');
    if (!f.productSlug) p.push('Product');
    if (!f.boxColorRal.trim()) p.push('Box color');
    if (!(amount > 0)) p.push('Price');
    if (f.paymentType === 'deposit' && !(Number(f.depositAmount) > 0)) p.push('Deposit amount');
    return p;
  }, [f, amount]);

  function pickProduct(slug: string) {
    const prod = products.find((p) => p.slug === slug);
    setF((prev) => ({
      ...prev,
      productSlug: slug,
      amount:
        prod && (prod.discountPrice || prod.price) ? String(prod.discountPrice || prod.price) : prev.amount,
    }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (problems.length) {
      toast.error(`Missing: ${problems.join(', ')}`);
      return;
    }
    setBusy(true);
    try {
      const res = await api<{ data: { _id: string; jobNumber: string } }>('/jobs', {
        method: 'POST',
        json: {
          customer: {
            name: f.name.trim(),
            email: f.email.trim() || undefined,
            phone: f.phone,
            companyName: f.companyName.trim() || undefined,
          },
          deliveryAddress: {
            line1: f.line1.trim(),
            line2: f.line2.trim(),
            city: f.city.trim(),
            state: f.state,
            zip: f.zip.trim(),
          },
          productSlug: f.productSlug,
          boxColorRal: f.boxColorRal.trim(),
          doorColorRal: f.doorColorRal.trim() || undefined,
          paintType: f.paintType,
          amount,
          shipmentFee: shipping || undefined,
          taxRate: rate,
          paymentType: f.paymentType,
          depositAmount: f.paymentType === 'deposit' ? Number(f.depositAmount) || undefined : undefined,
          paymentStatus: f.paymentStatus,
          notes: f.notes.trim() || undefined,
        },
      });
      toast.success(`Order ${res.data.jobNumber} created — confirmation emailed`);
      nav(`/jobs/${res.data._id}`);
    } catch (err: any) {
      toast.error(err.message || 'Could not create the order');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="admin-page">
      <header className="adm-header">
        <div>
          <p className="adm-eyebrow">
            <Link to="/jobs" className="jd-back">
              ← Orders
            </Link>
          </p>
          <h1 className="adm-title">New order</h1>
          <p className="adm-sub">For phone, showroom and email orders. Website orders arrive automatically.</p>
        </div>
      </header>

      <form className="stack" style={{ gap: '1rem', maxWidth: 860 }} onSubmit={submit}>
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Customer</h2>
              <p>We match existing customers by email or phone.</p>
            </div>
          </div>
          <div className="dv-grid">
            <label className="stack">
              <span className="jd-meta-label">Full name *</span>
              <input value={f.name} onChange={(e) => set('name', e.target.value)} required autoComplete="off" />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Company (optional)</span>
              <input value={f.companyName} onChange={(e) => set('companyName', e.target.value)} />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Email (optional — order emails are skipped without it)</span>
              <input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Phone *</span>
              <PhoneInput value={f.phone} onChange={(v: string) => set('phone', v)} required />
            </label>
          </div>
        </section>

        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Delivery address</h2>
              <p>The state sets the customer’s time zone and default sales tax.</p>
            </div>
          </div>
          <div className="dv-grid">
            <label className="stack" style={{ gridColumn: '1 / -1' }}>
              <span className="jd-meta-label">Street address *</span>
              <input value={f.line1} onChange={(e) => set('line1', e.target.value)} autoComplete="off" />
            </label>
            <label className="stack" style={{ gridColumn: '1 / -1' }}>
              <span className="jd-meta-label">Apt, suite, unit (optional)</span>
              <input value={f.line2} onChange={(e) => set('line2', e.target.value)} />
            </label>
            <label className="stack">
              <span className="jd-meta-label">City *</span>
              <input value={f.city} onChange={(e) => set('city', e.target.value)} />
            </label>
            <label className="stack">
              <span className="jd-meta-label">State *</span>
              <select value={f.state} onChange={(e) => set('state', e.target.value)}>
                <option value="">Select…</option>
                {US_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack">
              <span className="jd-meta-label">ZIP *</span>
              <input
                value={f.zip}
                onChange={(e) => set('zip', e.target.value)}
                inputMode="numeric"
                placeholder="12345"
                maxLength={10}
              />
            </label>
          </div>
        </section>

        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Box</h2>
              <p>What the workshop will build.</p>
            </div>
          </div>
          <div className="dv-grid">
            <label className="stack">
              <span className="jd-meta-label">Product *</span>
              <select value={f.productSlug} onChange={(e) => pickProduct(e.target.value)}>
                <option value="">{products.length ? 'Select a product' : 'No active products — add one in Products'}</option>
                {products.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                    {p.price ? ` — ${formatUsd(p.discountPrice || p.price)}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="stack">
              <span className="jd-meta-label">Box color (RAL) *</span>
              <input
                list="new-order-ral"
                value={f.boxColorRal}
                onChange={(e) => set('boxColorRal', e.target.value)}
                placeholder="RAL9005"
              />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Door color (RAL)</span>
              <input
                list="new-order-ral"
                value={f.doorColorRal}
                onChange={(e) => set('doorColorRal', e.target.value)}
                placeholder="Same as box"
              />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Paint finish</span>
              <select value={f.paintType} onChange={(e) => set('paintType', e.target.value as any)}>
                {PAINT_TYPES.map((p) => (
                  <option key={p} value={p}>
                    {p === 'matt' ? 'Matte' : 'Glossy'}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <datalist id="new-order-ral">
            {ralCatalog.map((c: any) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </datalist>
        </section>

        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Price & payment</h2>
              <p>USD. Sales tax applies to the box price, not shipping.</p>
            </div>
          </div>
          <div className="dv-grid">
            <label className="stack">
              <span className="jd-meta-label">Price *</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={f.amount}
                onChange={(e) => set('amount', e.target.value)}
              />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Shipping</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={f.shipmentFee}
                onChange={(e) => set('shipmentFee', e.target.value)}
              />
            </label>
            <label className="stack">
              <span className="jd-meta-label">
                Sales tax %{stateRate != null && f.state ? ` (${f.state} default ${stateRate}%)` : ''}
              </span>
              <input
                type="number"
                min={0}
                max={20}
                step="0.001"
                value={f.taxRate}
                onChange={(e) => {
                  setRateTouched(true);
                  set('taxRate', e.target.value);
                }}
              />
            </label>
            <label className="stack">
              <span className="jd-meta-label">Payment terms</span>
              <select value={f.paymentType} onChange={(e) => set('paymentType', e.target.value as any)}>
                <option value="full">Full payment</option>
                <option value="deposit">Deposit, then balance</option>
              </select>
            </label>
            {f.paymentType === 'deposit' && (
              <label className="stack">
                <span className="jd-meta-label">Deposit amount *</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={f.depositAmount}
                  onChange={(e) => set('depositAmount', e.target.value)}
                />
              </label>
            )}
            <label className="stack">
              <span className="jd-meta-label">Payment received?</span>
              <select value={f.paymentStatus} onChange={(e) => set('paymentStatus', e.target.value as any)}>
                <option value="pending">Not yet — send a payment link later</option>
                {f.paymentType === 'deposit' && <option value="partial">Deposit received</option>}
                <option value="paid">Paid in full</option>
              </select>
            </label>
          </div>
          <dl className="jd-facts">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatUsd(amount)}</dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd>{formatUsd(shipping)}</dd>
            </div>
            <div>
              <dt>Sales tax ({rate}%)</dt>
              <dd>{formatUsd(tax)}</dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd>
                <strong>{formatUsd(total)}</strong>
              </dd>
            </div>
          </dl>
          <label className="stack">
            <span className="jd-meta-label">Notes</span>
            <textarea rows={3} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
          </label>
        </section>

        <div className="row" style={{ alignItems: 'center' }}>
          <button type="submit" disabled={busy}>
            {busy ? 'Creating…' : 'Create order'}
          </button>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            The customer is emailed an order confirmation right away.
          </span>
        </div>
      </form>
    </div>
  );
}
