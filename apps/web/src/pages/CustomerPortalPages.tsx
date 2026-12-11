/**
 * Public, unauthenticated pages customers reach from email links:
 *   /p/schedule/:token — pick a delivery window or ask for another time
 *   /p/sign/:token     — sign & acknowledge receipt after delivery
 * Rendered outside AppShell; talk to /api/v1/public/portal with plain fetch.
 */
import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { BRAND } from '@dropv-ops/shared';
import { API_BASE } from '../api';
import { SignaturePad } from '../components/jobs/detail/SignaturePad';

type Summary = {
  jobNumber: string;
  status: string;
  statusLabel: string;
  customerFirstName: string;
  product: string;
  address: string;
  timezoneLabel: string;
  support: { email: string; phone: string };
};

type ScheduleData = Summary & {
  canPick: boolean;
  canReschedule: boolean;
  slots: Array<{ index: number; label: string }>;
  confirmed: { label: string; by: string | null } | null;
  changeRequested: string | null;
};

type SignData = Summary & {
  customerName: string;
  boxSerial: string | null;
  deliveredAt: string | null;
  deliveryPhotoUrl: string | null;
  acknowledgement: string;
  canSign: boolean;
  signed: { by: string; at: string | null } | null;
};

async function portal<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/public/portal${path}`, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message || 'Something went wrong. Please try again.');
  return json.data as T;
}

function Shell({ children, summary }: { children: ReactNode; summary?: Summary | null }) {
  useEffect(() => {
    document.title = `${BRAND.name} — Your delivery`;
  }, []);
  const support = summary?.support || { email: BRAND.supportEmail, phone: BRAND.supportPhone };
  return (
    <div className="pt-page">
      <header className="pt-header">
        <span className="pt-logo">
          drop<span>V</span>
        </span>
      </header>
      <main className="pt-card">{children}</main>
      <footer className="pt-footer">
        Questions? <a href={`mailto:${support.email}`}>{support.email}</a>
        {support.phone ? (
          <>
            {' · '}
            <a href={`tel:${support.phone.replace(/[^\d+]/g, '')}`}>{support.phone}</a>
          </>
        ) : null}
      </footer>
    </div>
  );
}

function OrderFacts({ s }: { s: Summary }) {
  return (
    <dl className="pt-facts">
      <div>
        <dt>Order</dt>
        <dd>{s.jobNumber}</dd>
      </div>
      <div>
        <dt>Product</dt>
        <dd>{s.product}</dd>
      </div>
      {s.address ? (
        <div className="pt-wide">
          <dt>Delivery address</dt>
          <dd>{s.address}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function LoadState({ error }: { error: string | null }) {
  return (
    <Shell>
      {error ? (
        <>
          <h1>Link unavailable</h1>
          <p className="pt-muted">{error}</p>
        </>
      ) : (
        <p className="pt-muted">Loading…</p>
      )}
    </Shell>
  );
}

export function PublicSchedulePage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<ScheduleData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [request, setRequest] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    portal<ScheduleData>(`/schedule/${encodeURIComponent(token)}`)
      .then((d) => {
        setData(d);
        if (!d.canPick && d.canReschedule) setAsking(false);
      })
      .catch((e) => setError(e.message));
  }, [token]);

  if (!data) return <LoadState error={error} />;

  async function confirm() {
    if (picked == null) return;
    setBusy(true);
    setFormError(null);
    try {
      const r = await portal<{ confirmed: string }>(`/schedule/${encodeURIComponent(token)}`, { slotIndex: picked });
      setDone(`Your delivery is booked for ${r.confirmed}. We’ve emailed you a confirmation with a calendar invite.`);
    } catch (e: any) {
      setFormError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest(e: FormEvent) {
    e.preventDefault();
    if (request.trim().length < 3) return;
    setBusy(true);
    setFormError(null);
    try {
      await portal(`/schedule/${encodeURIComponent(token)}`, { requestChange: request.trim() });
      setDone('Thanks — our delivery team will contact you shortly with new options.');
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell summary={data}>
      <p className="pt-eyebrow">Order {data.jobNumber}</p>
      {done ? (
        <>
          <h1>All set</h1>
          <p className="pt-lead">{done}</p>
        </>
      ) : (
        <>
          <h1>
            {data.canPick
              ? 'Choose your delivery time'
              : data.confirmed
                ? 'Your delivery is scheduled'
                : 'Delivery scheduling'}
          </h1>
          <p className="pt-lead">
            Hi {data.customerFirstName || 'there'},{' '}
            {data.canPick
              ? 'your dropV Box is built, tested and ready. Pick the window that suits you best.'
              : data.confirmed
                ? 'here are your delivery details.'
                : 'this link has no delivery times to choose right now.'}
          </p>

          {data.confirmed && (
            <div className="pt-highlight">
              <span>Delivery window</span>
              <strong>{data.confirmed.label}</strong>
            </div>
          )}

          {data.canPick && (
            <div className="pt-slots" role="radiogroup" aria-label="Delivery windows">
              {data.slots.map((s) => (
                <label key={s.index} className={`pt-slot${picked === s.index ? ' is-picked' : ''}`}>
                  <input
                    type="radio"
                    name="slot"
                    checked={picked === s.index}
                    onChange={() => setPicked(s.index)}
                  />
                  <span>{s.label}</span>
                </label>
              ))}
              <p className="pt-muted pt-small">Times shown in {data.timezoneLabel}.</p>
              <button type="button" className="pt-btn" disabled={picked == null || busy} onClick={confirm}>
                {busy ? 'Booking…' : 'Confirm delivery time'}
              </button>
            </div>
          )}

          {data.changeRequested && !asking ? (
            <p className="pt-note">
              You asked for another time: “{data.changeRequested}”. Our team will be in touch.
            </p>
          ) : null}

          {(data.canPick || data.canReschedule) &&
            (asking ? (
              <form className="pt-form" onSubmit={sendRequest}>
                <label htmlFor="pt-request">When works better for you?</label>
                <textarea
                  id="pt-request"
                  rows={3}
                  value={request}
                  onChange={(e) => setRequest(e.target.value)}
                  placeholder="e.g. Any weekday after 4 PM, or Saturday morning"
                />
                <div className="pt-row">
                  <button type="submit" className="pt-btn" disabled={busy || request.trim().length < 3}>
                    {busy ? 'Sending…' : 'Send request'}
                  </button>
                  <button type="button" className="pt-btn pt-btn-ghost" onClick={() => setAsking(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button type="button" className="pt-link" onClick={() => setAsking(true)}>
                {data.canPick ? 'None of these work? Request another time' : 'Need to change it? Request another time'}
              </button>
            ))}

          {formError && <p className="pt-error">{formError}</p>}
          <OrderFacts s={data} />
        </>
      )}
    </Shell>
  );
}

export function PublicSignPage() {
  const { token = '' } = useParams();
  const [data, setData] = useState<SignData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [ack, setAck] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    portal<SignData>(`/sign/${encodeURIComponent(token)}`)
      .then((d) => {
        setData(d);
        setName(d.customerName || '');
      })
      .catch((e) => setError(e.message));
  }, [token]);

  if (!data) return <LoadState error={error} />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!signature || !ack || name.trim().length < 2) return;
    setBusy(true);
    setFormError(null);
    try {
      await portal(`/sign/${encodeURIComponent(token)}`, {
        signedByName: name.trim(),
        signatureDataUrl: signature,
        acknowledged: true,
      });
      setDone(true);
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell summary={data}>
      <p className="pt-eyebrow">Order {data.jobNumber}</p>
      {done || data.signed ? (
        <>
          <h1>Thank you!</h1>
          <p className="pt-lead">
            {done
              ? 'Your signature is recorded and your order is complete. A copy of your signed delivery receipt is on its way to your inbox.'
              : `This delivery was already signed${data.signed?.by ? ` by ${data.signed.by}` : ''}${
                  data.signed?.at ? ` on ${data.signed.at}` : ''
                }.`}
          </p>
          <OrderFacts s={data} />
        </>
      ) : !data.canSign ? (
        <>
          <h1>Not ready to sign yet</h1>
          <p className="pt-lead">You’ll be able to sign once your box has been delivered.</p>
          <OrderFacts s={data} />
        </>
      ) : (
        <form onSubmit={submit} className="pt-form">
          <h1>Confirm your delivery</h1>
          <p className="pt-lead">
            Hi {data.customerFirstName || 'there'}, please check your dropV Box and sign below to confirm you received
            it.
          </p>

          <dl className="pt-facts">
            <div>
              <dt>Order</dt>
              <dd>{data.jobNumber}</dd>
            </div>
            <div>
              <dt>Product</dt>
              <dd>{data.product}</dd>
            </div>
            {data.boxSerial ? (
              <div>
                <dt>Box serial</dt>
                <dd>{data.boxSerial}</dd>
              </div>
            ) : null}
            {data.deliveredAt ? (
              <div>
                <dt>Delivered</dt>
                <dd>{data.deliveredAt}</dd>
              </div>
            ) : null}
            {data.address ? (
              <div className="pt-wide">
                <dt>Address</dt>
                <dd>{data.address}</dd>
              </div>
            ) : null}
          </dl>

          {data.deliveryPhotoUrl ? (
            <figure className="pt-photo">
              <img src={data.deliveryPhotoUrl} alt="Your delivered dropV Box" />
              <figcaption>Photo taken at delivery</figcaption>
            </figure>
          ) : null}

          <div className="pt-terms">{data.acknowledgement}</div>

          <label htmlFor="pt-name">Full name</label>
          <input
            id="pt-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            required
            minLength={2}
          />

          <label>Signature</label>
          <div className="pt-pad">
            <SignaturePad onChange={setSignature} disabled={busy} />
          </div>

          <label className="pt-check">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>I confirm I received my dropV Box in good condition and agree to the acknowledgement above.</span>
          </label>

          {formError && <p className="pt-error">{formError}</p>}
          <button type="submit" className="pt-btn" disabled={busy || !signature || !ack || name.trim().length < 2}>
            {busy ? 'Submitting…' : 'Sign & confirm delivery'}
          </button>
        </form>
      )}
    </Shell>
  );
}
