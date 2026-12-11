import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api';
import { toast } from '../Toast';

type EventRow = { event: string; label: string; when: string; stage: string; enabled: boolean };

/** Toggle customer email events, ops BCC, and preview each template. */
export function CustomerEmailsPanel({ canManage }: { canManage: boolean }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [bcc, setBcc] = useState('');
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ event: string; subject: string; html: string } | null>(null);

  const load = useCallback(async () => {
    const r = await api<{ data: { bcc: string; events: EventRow[] } }>('/email/events');
    setEvents(r.data.events);
    setBcc(r.data.bcc || '');
  }, []);

  useEffect(() => {
    load().catch((e) => toast.error(e.message));
  }, [load]);

  async function save(next: EventRow[], nextBcc = bcc) {
    setSaving(true);
    try {
      await api('/email/settings', {
        method: 'PUT',
        json: { disabledEvents: next.filter((e) => !e.enabled).map((e) => e.event), bcc: nextBcc.trim() },
      });
      setEvents(next);
      toast.success('Email settings saved');
    } catch (e: any) {
      toast.error(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  async function openPreview(event: string) {
    try {
      const r = await api<{ data: { subject: string; html: string } }>(`/email/previews/${event}?format=json`);
      setPreview({ event, ...r.data });
    } catch (e: any) {
      toast.error(e.message || 'Preview failed');
    }
  }

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <section className="adm-card stack">
        <div className="adm-card-head">
          <div>
            <h2>Customer emails</h2>
            <p>One email goes out for each step of the order. Turned-off events are skipped and logged.</p>
          </div>
        </div>
        <label className="stack" style={{ maxWidth: 420 }}>
          <span className="jd-meta-label">BCC operations on every customer email</span>
          <div className="row">
            <input
              type="email"
              value={bcc}
              placeholder="ops@dropv.com"
              disabled={!canManage}
              onChange={(e) => setBcc(e.target.value)}
            />
            {canManage && (
              <button type="button" className="secondary btn-compact" disabled={saving} onClick={() => save(events)}>
                Save
              </button>
            )}
          </div>
        </label>
        <table className="data-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Sent when</th>
              <th>Stage</th>
              <th>On</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {events.map((ev) => (
              <tr key={ev.event}>
                <td>
                  <strong>{ev.label}</strong>
                </td>
                <td className="muted">{ev.when}</td>
                <td>{ev.stage}</td>
                <td>
                  <input
                    type="checkbox"
                    checked={ev.enabled}
                    disabled={!canManage || saving}
                    onChange={() =>
                      save(events.map((e) => (e.event === ev.event ? { ...e, enabled: !e.enabled } : e)))
                    }
                  />
                </td>
                <td>
                  <button type="button" className="secondary btn-compact" onClick={() => openPreview(ev.event)}>
                    Preview
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {preview && (
        <section className="adm-card stack">
          <div className="adm-card-head">
            <div>
              <h2>Preview</h2>
              <p>
                Subject: <strong>{preview.subject}</strong> (sample data)
              </p>
            </div>
            <button type="button" className="secondary btn-compact" onClick={() => setPreview(null)}>
              Close
            </button>
          </div>
          <iframe
            title="Email preview"
            srcDoc={preview.html}
            sandbox=""
            style={{ width: '100%', height: 720, border: '1px solid var(--border, #ddd)', borderRadius: 8, background: '#fff' }}
          />
        </section>
      )}
    </div>
  );
}
