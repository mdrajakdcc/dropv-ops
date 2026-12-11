import { ReactNode, useEffect } from 'react';

type Props = {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Extra-wide dialog for dense content (e.g. site survey answers) */
  size?: 'xl';
  /** When false, only the Close button dismisses the dialog. */
  closeOnBackdrop?: boolean;
};

export function AdminModal({
  open,
  title,
  description,
  onClose,
  children,
  wide,
  size,
  closeOnBackdrop = true,
}: Props) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && closeOnBackdrop) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose, closeOnBackdrop]);

  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtml = html.style.overflow;
    const prevBody = body.style.overflow;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    return () => {
      html.style.overflow = prevHtml;
      body.style.overflow = prevBody;
    };
  }, [open]);

  if (!open) return null;

  const sizeClass = size === 'xl' ? 'xl' : wide ? 'wide' : '';

  return (
    <div className="adm-modal-root" role="presentation">
      {closeOnBackdrop ? (
        <button type="button" className="adm-modal-backdrop" aria-label="Close dialog" onClick={onClose} />
      ) : (
        <div className="adm-modal-backdrop" aria-hidden />
      )}
      <div
        className={`adm-modal${sizeClass ? ` ${sizeClass}` : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="adm-modal-title"
      >
        <div className="adm-modal-head">
          <div>
            <h2 id="adm-modal-title">{title}</h2>
            {description && <p>{description}</p>}
          </div>
          <button type="button" className="secondary btn-compact" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="adm-modal-body">{children}</div>
      </div>
    </div>
  );
}
