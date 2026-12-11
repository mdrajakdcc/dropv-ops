import { FormEvent, useEffect, useState } from 'react';
import { LEAD_SOURCES, isValidUsPhone, normalizeUsPhone } from '@dropv-ops/shared';
import { api } from '../../api';
import { toast } from '../Toast';
import { AdminModal } from '../admin/AdminModal';
import { PhoneInput } from '../PhoneInput';
import { sourceLabel } from './types';

type Props = {
  open: boolean;
  onClose: () => void;
  onCreated: () => Promise<void>;
};

const emptyForm = { name: '', email: '', phone: '', source: 'website' as string, notes: '' };

export function NewLeadModal({ open, onClose, onCreated }: Props) {
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(emptyForm);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast.error('Name is required');
      return;
    }
    if (!isValidUsPhone(form.phone)) {
      toast.error('Enter a valid US phone number, e.g. (555) 123-4567');
      return;
    }
    const email = form.email.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Enter a valid email or leave it blank');
      return;
    }
    setSaving(true);
    try {
      await api('/leads', {
        method: 'POST',
        json: {
          name,
          email: email || undefined,
          phone: normalizeUsPhone(form.phone),
          source: form.source,
          notes: form.notes.trim() || undefined,
        },
      });
      onClose();
      toast.success('Lead created');
      await onCreated();
    } catch (err: any) {
      toast.error(err.message || 'Could not create lead');
    } finally {
      setSaving(false);
    }
  }

  return (
    <AdminModal
      open={open}
      title="New lead"
      description="Capture contact details and source. You can qualify on the lead page."
      onClose={onClose}
    >
      <form className="stack" onSubmit={submit}>
        <div className="adm-form-grid">
          <label className="field">
            <span>Name *</span>
            <input
              required
              autoFocus
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Customer or contact name"
            />
          </label>
          <label className="field">
            <span>Source</span>
            <select
              value={form.source}
              onChange={(e) => setForm({ ...form, source: e.target.value })}
              aria-label="Lead source"
            >
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {sourceLabel(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Phone number *</span>
            <PhoneInput
              required
              value={form.phone}
              onChange={(phone) => setForm({ ...form, phone })}
              placeholder="(555) 123-4567"
            />
          </label>
          <label className="field">
            <span>Email</span>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="Optional"
            />
          </label>
        </div>
        <label className="field">
          <span>Notes</span>
          <textarea
            rows={3}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Optional context for the team"
          />
        </label>
        <div className="adm-actions adm-actions-row">
          <button type="submit" className="btn-compact" disabled={saving}>
            {saving ? 'Creating…' : 'Create lead'}
          </button>
          <button type="button" className="secondary btn-compact" onClick={onClose} disabled={saving}>
            Cancel
          </button>
        </div>
      </form>
    </AdminModal>
  );
}
