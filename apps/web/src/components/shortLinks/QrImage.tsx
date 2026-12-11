import { useEffect, useState } from 'react';
import { qrDataUrl } from './qr';

type Props = {
  value: string;
  size?: number;
  alt?: string;
  className?: string;
};

export function QrImage({ value, size = 56, alt = '', className }: Props) {
  const [src, setSrc] = useState('');

  useEffect(() => {
    let alive = true;
    qrDataUrl(value, size * 2)
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc('');
      });
    return () => {
      alive = false;
    };
  }, [value, size]);

  if (!src) {
    return (
      <span className="sl-qr-placeholder muted" style={{ width: size, height: size }} aria-hidden>
        …
      </span>
    );
  }

  return <img className={className} src={src} alt={alt} width={size} height={size} />;
}
