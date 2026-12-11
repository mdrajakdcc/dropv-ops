import { useState, type MouseEvent } from 'react';
import { toast } from './Toast';

type Props = {
  url: string;
  label?: string;
};

export function CopyMapsLink({ url, label = 'Copy maps link' }: Props) {
  const [copied, setCopied] = useState(false);
  if (!url) return null;

  async function copy(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Google Maps link copied');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy Google Maps link', url);
    }
  }

  return (
    <button
      type="button"
      className={`copy-maps-link${copied ? ' is-copied' : ''}`}
      onClick={copy}
      title="Copy Google Maps link"
    >
      {copied ? 'Copied ✓' : label}
    </button>
  );
}
