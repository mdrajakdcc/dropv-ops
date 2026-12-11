import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api';

type ConfirmState = 'idle' | 'loading' | 'paid' | 'pending' | 'error';

export function SuccessPaymentPage() {
  const [searchParams] = useSearchParams();
  const status = (searchParams.get('status') || '').toLowerCase();
  const jobNumber = searchParams.get('job') || '';
  const sessionId = searchParams.get('session_id') || '';
  const cancelled = status === 'cancelled' || status === 'canceled';

  const [confirm, setConfirm] = useState<ConfirmState>(
    cancelled ? 'idle' : sessionId ? 'loading' : 'idle'
  );
  const [resolvedJob, setResolvedJob] = useState(jobNumber);

  useEffect(() => {
    if (cancelled || !sessionId) return;

    let alive = true;
    (async () => {
      try {
        const res = await api<{
          data: { paid: boolean; jobNumber?: string; paymentStatus: string };
        }>('/integrations/stripe/confirm-checkout', {
          method: 'POST',
          json: { sessionId },
        });
        if (!alive) return;
        if (res.data.jobNumber) setResolvedJob(res.data.jobNumber);
        setConfirm(res.data.paid ? 'paid' : 'pending');
      } catch {
        if (!alive) return;
        // Webhook may still mark paid — show success UI from Stripe redirect
        setConfirm(status === 'success' ? 'paid' : 'error');
      }
    })();

    return () => {
      alive = false;
    };
  }, [cancelled, sessionId, status]);

  const showSuccess = !cancelled && (confirm === 'paid' || confirm === 'idle' || confirm === 'loading');

  return (
    <div className="pay-result-wrap">
      <div className={`pay-result-card${cancelled ? ' is-cancelled' : ' is-success'}`}>
        <div className="pay-result-brand">
          <img src="/dropv-logo.png" alt="dropV" />
        </div>

        {cancelled ? (
          <>
            <span className="pay-result-pill is-warn">Payment cancelled</span>
            <h1>No charge was made</h1>
            <p className="pay-result-copy">
              You left checkout before completing payment
              {resolvedJob ? (
                <>
                  {' '}
                  for order <strong>{resolvedJob}</strong>
                </>
              ) : null}
              . You can use the payment link in your email whenever you are ready.
            </p>
          </>
        ) : confirm === 'loading' ? (
          <>
            <span className="pay-result-pill">Confirming…</span>
            <h1>Processing your payment</h1>
            <p className="pay-result-copy">Please wait a moment while we confirm with Stripe.</p>
          </>
        ) : confirm === 'pending' ? (
          <>
            <span className="pay-result-pill is-warn">Payment pending</span>
            <h1>Almost there</h1>
            <p className="pay-result-copy">
              Stripe has not marked this checkout as paid yet
              {resolvedJob ? (
                <>
                  {' '}
                  for order <strong>{resolvedJob}</strong>
                </>
              ) : null}
              . If you completed payment, it should update shortly.
            </p>
          </>
        ) : confirm === 'error' ? (
          <>
            <span className="pay-result-pill is-warn">Could not verify</span>
            <h1>Thanks — we received your checkout</h1>
            <p className="pay-result-copy">
              If you paid successfully, our team will see it shortly. Questions? Contact{' '}
              <a href="mailto:sales@dropv.com">sales@dropv.com</a>.
            </p>
          </>
        ) : (
          <>
            <span className="pay-result-pill is-ok">Payment successful</span>
            <h1>Thank you</h1>
            <p className="pay-result-copy">
              Your payment
              {resolvedJob ? (
                <>
                  {' '}
                  for order <strong>{resolvedJob}</strong>
                </>
              ) : null}{' '}
              was received. Our team will prepare and ship your dropV order.
            </p>
          </>
        )}

        <div className="pay-result-actions">
          <a className="btn-compact" href="https://dropv.com">
            Visit dropv.com
          </a>
          <a className="secondary btn-compact" href="mailto:sales@dropv.com">
            Contact sales
          </a>
        </div>

        {showSuccess && !cancelled && confirm === 'paid' ? (
          <p className="pay-result-foot muted">A receipt may also arrive from Stripe by email.</p>
        ) : null}

       
      </div>
    </div>
  );
}
