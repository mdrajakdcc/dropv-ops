import { useEffect, useState } from 'react';
import { US_STATES } from '@dropv-ops/shared';
import { api } from '../../api';
import { toast } from '../Toast';

/** Default sales tax % per US state. Each order can still override its own rate. */
export function SalesTaxPanel({ canManage }: { canManage: boolean }) {
  const [rates, setRates] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [defaultRate, setDefaultRate] = useState(0);
  const [filter, setFilter] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api<{ data: { state: string; rate: number }[]; defaultRate: number }>('/sales-tax')
      .then((r) => {
        const m: Record<string, string> = {};
        for (const row of r.data) m[row.state] = String(row.rate);
        setRates(m);
        setSaved(m);
        setDefaultRate(r.defaultRate || 0);
      })
      .catch((e) => toast.error(e.message));
  }, []);

  const changed = US_STATES.filter((s) => (rates[s.code] ?? '') !== (saved[s.code] ?? ''));

  async function save() {
    const bad = changed.find((s) => rates[s.code] !== '' && !(Number(rates[s.code]) >= 0 && Number(rates[s.code]) <= 20));
    if (bad) {
      toast.error(`${bad.name}: rate must be between 0 and 20`);
      return;
    }
    setSaving(true);
    try {
      await api('/sales-tax', {
        method: 'PUT',
        json: { rates: changed.map((s) => ({ state: s.code, rate: Number(rates[s.code] || 0) })) },
      });
      setSaved({ ...rates });
      toast.success(`Saved ${changed.length} rate${changed.length === 1 ? '' : 's'}`);
    } catch (e: any) {
      toast.error(e.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  }

  const q = filter.trim().toLowerCase();
  const rows = US_STATES.filter((s) => !q || s.name.toLowerCase().includes(q) || s.code.toLowerCase() === q);

  return (
    <section className="adm-card stack">
      <div className="adm-card-head">
        <div>
          <h2>Sales tax by state</h2>
          <p>
            Default rate for new orders in each state. Blank states use {defaultRate}% (SALES_TAX_DEFAULT_RATE).
            Check rates with your accountant; local taxes vary by city and county.
          </p>
        </div>
        {canManage && (
          <button type="button" disabled={saving || !changed.length} onClick={save}>
            {saving ? 'Saving…' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'Saved'}
          </button>
        )}
      </div>
      <input placeholder="Filter states…" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 280 }} />
      <table className="data-table">
        <thead>
          <tr>
            <th>State</th>
            <th style={{ width: 160 }}>Rate %</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.code}>
              <td>
                {s.name} <span className="muted">({s.code})</span>
              </td>
              <td>
                <input
                  type="number"
                  min={0}
                  max={20}
                  step="0.001"
                  placeholder={String(defaultRate)}
                  value={rates[s.code] ?? ''}
                  disabled={!canManage}
                  onChange={(e) => setRates((p) => ({ ...p, [s.code]: e.target.value }))}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
