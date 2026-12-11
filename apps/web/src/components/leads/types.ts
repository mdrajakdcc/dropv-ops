import type { LeadSource } from '@dropv-ops/shared';
import { LEAD_SOURCE_LABELS, formatUsd } from '@dropv-ops/shared';

export type LeadRow = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
  stage: string;
  source: string;
  amount?: number;
  notes?: string;
  followUpAt?: string | null;
  ownerId?: { _id?: string; name?: string; email?: string } | null;
  jobId?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

const STAGE_LABELS: Record<string, string> = {
  new: 'New',
  contacted: 'Contacted',
  follow_up: 'Follow-up',
  confirmed: 'Confirmed',
  lost: 'Lost',
};

export function stageLabel(stage: string) {
  return STAGE_LABELS[stage] || stage.replaceAll('_', ' ');
}

export function sourceLabel(source: string) {
  return (
    LEAD_SOURCE_LABELS[source as LeadSource] ||
    source.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

export function formatMoney(amount?: number) {
  if (amount == null || Number.isNaN(amount)) return '—';
  return formatUsd(amount);
}

export function formatRelativeDate(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Pipeline stages that are still open (not confirmed/lost). */
export function isOpenStage(stage: string) {
  return stage !== 'confirmed' && stage !== 'lost';
}
