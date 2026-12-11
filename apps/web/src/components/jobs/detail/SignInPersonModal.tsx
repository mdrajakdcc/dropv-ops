import { FormEvent, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../../../api';
import { toast } from '../../Toast';
import { AdminModal } from '../../admin/AdminModal';
import { SignaturePad } from './SignaturePad';

type Props = {
  open: boolean;
  jobId: string;
  jobNumber: string;
  defaultName?: string;
  onClose: () => void;
  onSigned: () => void | Promise<void>;
};

/** Customer signs on the staff device (admin portal) — same acknowledgement as the emailed link. */
export function SignInPersonModal({ open, jobId, jobNumber, defaultName, onClose, onSigned }: Props) {
  const [terms, setTerms] = useState('');
  const [name, setName] = useState(defaultName || '');
  const [signature, setSignature] = useState<string | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(defaultName || '');
    setSignature(null);
    setAgreed(false);
    api<{ data: { acknowledgement: string } }>(`/jobs/${jobId}/signature/terms`)
      .then((r) => setTerms(r.data.acknowledgement || ''))
      .catch(() => setTerms(''));
  }, [open, jobId, defaultName]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return toast.error('Enter the name of the person signing');
    if (!signature) return toast.error('Ask the customer to sign in the box');
    if (!agreed) return toast.error('The customer must accept the acknowledgement');
    setBusy(true);
    try {
      await api(`/jobs/${jobId}/signature`, {
        method: 'POST',
        json: { signedByName: name.trim(), signatureDataUrl: signature, acknowledged: true },
      });
      toast.success('Signed — order completed');
      onClose();
      await onSigned();
    } catch (err: any) {
      toast.error(err.message || 'Could not save the signature');
    } finally {
      setBusy(false);
    }
  }

  // Portal to <body> so it layers correctly when opened from the Delivery pop-up
  return createPortal(
    <AdminModal
      open={open}
      title="Customer signature"
      description={`${jobNumber} · hand the device to the customer to sign`}
      onClose={onClose}
      closeOnBackdrop={!busy}
      wide
    >
      <form className="stack" onSubmit={submit}>
        {terms && <div className="pt-terms">{terms}</div>}
        <label className="stack">
          <span className="jd-meta-label">Name of person signing *</span>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={busy} />
        </label>
        <div className="stack">
          <span className="jd-meta-label">Signature *</span>
          {open && <SignaturePad onChange={setSignature} disabled={busy} />}
        </div>
        <label className="row" style={{ alignItems: 'flex-start', gap: '0.5rem' }}>
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} disabled={busy} />
          <span>I confirm I received my dropV Box in good condition and agree to the acknowledgement above.</span>
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save signature & complete'}
          </button>
        </div>
      </form>
    </AdminModal>,
    document.body
  );
}
