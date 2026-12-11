import { useEffect, useState } from 'react';
import { formatDateTime } from '@dropv-ops/shared';
import { api } from '../../../api';
import { toast } from '../../Toast';
import { EmptyState } from '../../admin/EmptyState';

type EmailLog = {
  _id: string;
  event: string;
  to?: string;
  subject?: string;
  status: 'sent' | 'skipped' | 'failed' | 'disabled';
  error?: string;
  createdAt: string;
};

type EventInfo = { event: string; label: string; enabled: boolean };

const STATUS_TONE: Record<string, 'on' | 'warn' | 'off'> = {
  sent: 'on',
  skipped: 'warn',
  disabled: 'warn',
  failed: 'off',
};

/** Events staff may re-send by hand (payment links go through the payment card) */
const RESENDABLE = new Set([
  'order_received',
  'order_confirmed',
  'box_ready_pick_time',
  'delivery_scheduled',
  'out_for_delivery',
  'delivered_sign',
  'signature_reminder',
  'completed',
]);

export function EmailLogPanel({ jobId, canResend }: { jobId: string; canResend: boolean }) {
  const [logs, setLogs] = useState<EmailLog[] | null>(null);
  const [events, setEvents] = useState<EventInfo[]>([]);
  const [resendEvent, setResendEvent] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await api<{ data: EmailLog[] }>(`/email/logs?jobId=${jobId}`);
    setLogs(res.data);
  }

  useEffect(() => {
    load().catch((e) => {
      setLogs([]);
      toast.error(e.message || 'Could not load emails');
    });
    api<{ data: { events: EventInfo[] } }>('/email/events')
      .then((r) => setEvents(r.data.events))
      .catch(() => setEvents([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const labelFor = (key: string) => events.find((e) => e.event === key)?.label || key.replaceAll('_', ' ');

  async function resend() {
    if (!resendEvent) return;
    setBusy(true);
    try {
      const res = await api<{ data: { status: string } }>('/email/send', {
        method: 'POST',
        json: { jobId, event: resendEvent },
      });
      if (res.data.status === 'sent') toast.success('Email sent');
      else toast.error(`Email not sent (${res.data.status}) — check the log below`);
      setResendEvent('');
      await load();
    } catch (err: any) {
      toast.error(err.message || 'Could not send email');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="adm-card stack">
      <div className="adm-card-head">
        <div>
          <h2>Customer emails</h2>
          <p>Every update emailed to the customer for this order</p>
        </div>
      </div>

      {canResend && (
        <div className="row">
          <select value={resendEvent} onChange={(e) => setResendEvent(e.target.value)}>
            <option value="">Resend an email…</option>
            {events
              .filter((e) => RESENDABLE.has(e.event) && e.enabled)
              .map((e) => (
                <option key={e.event} value={e.event}>
                  {e.label}
                </option>
              ))}
          </select>
          <button type="button" className="secondary btn-compact" disabled={!resendEvent || busy} onClick={resend}>
            {busy ? 'Sending…' : 'Send'}
          </button>
        </div>
      )}

      {logs === null ? (
        <p className="muted">Loading…</p>
      ) : logs.length === 0 ? (
        <EmptyState title="No emails yet" body="Emails appear here as the order moves through each stage." />
      ) : (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Email</th>
                <th>To</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l._id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(l.createdAt)}</td>
                  <td>
                    <strong>{labelFor(l.event)}</strong>
                    {l.subject ? <div className="muted" style={{ fontSize: '0.82rem' }}>{l.subject}</div> : null}
                  </td>
                  <td>{l.to || '—'}</td>
                  <td>
                    <span className={`adm-status ${STATUS_TONE[l.status] || 'warn'}`} title={l.error || undefined}>
                      {l.status}
                    </span>
                    {l.error ? <div className="muted" style={{ fontSize: '0.78rem' }}>{l.error}</div> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
