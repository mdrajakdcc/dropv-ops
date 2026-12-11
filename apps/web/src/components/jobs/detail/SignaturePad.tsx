import { PointerEvent, useCallback, useEffect, useRef } from 'react';

type Props = {
  disabled?: boolean;
  onChange: (dataUrl: string | null) => void;
};

const PAD_HEIGHT = 160;

export function SignaturePad({ disabled, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const paintBlank = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const parent = canvas.parentElement;
    if (!parent) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(280, Math.floor(parent.getBoundingClientRect().width));
    const h = PAD_HEIGHT;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.25;
    ctx.strokeStyle = '#0f172a';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    dirty.current = false;
    onChangeRef.current(null);
  }, []);

  useEffect(() => {
    paintBlank();
    const onResize = () => {
      if (!dirty.current) paintBlank();
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [paintBlank]);

  function point(e: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function emit() {
    const canvas = canvasRef.current;
    if (!canvas || !dirty.current) {
      onChangeRef.current(null);
      return;
    }
    onChangeRef.current(canvas.toDataURL('image/png'));
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (disabled) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    canvas.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  }

  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    if (disabled || !drawing.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const from = last.current;
    if (!canvas || !ctx || !from) return;
    const to = point(e);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    last.current = to;
    dirty.current = true;
  }

  function onPointerUp(e: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    try {
      canvasRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    emit();
  }

  return (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <div className="signature-pad-frame">
        <canvas
          ref={canvasRef}
          className="signature-pad-canvas"
          aria-label="Customer signature pad"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      <div className="adm-actions">
        <button type="button" className="secondary btn-compact" disabled={disabled} onClick={paintBlank}>
          Clear
        </button>
      </div>
    </div>
  );
}

export function jobSignatureUrl(job: any): string {
  return job?.legalAcceptance?.signatureDataUrl || job?.customerSignatureDataUrl || '';
}

export function JobSignaturePreview({ job }: { job: any }) {
  const url = jobSignatureUrl(job);
  if (!url) {
    return <p className="muted" style={{ margin: 0 }}>No customer signature on file.</p>;
  }
  const name = job?.legalAcceptance?.signedByName;
  const at = job?.legalAcceptance?.signedAt;
  return (
    <div className="stack" style={{ gap: '0.4rem' }}>
      <img className="signature-preview" src={url} alt="Customer signature" />
      <p className="muted" style={{ margin: 0, fontSize: '0.85rem' }}>
        Signed by {name || 'customer'}
        {at
          ? ` · ${new Date(at).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}`
          : ''}
      </p>
    </div>
  );
}

