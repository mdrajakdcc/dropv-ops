/** en-US date helpers (MM/DD/YYYY, 12-hour clock) with an optional IANA timezone. */
const LOCALE = 'en-US';

function toDate(v: Date | string | number | null | undefined): Date | null {
  if (v == null || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 12/10/2026 */
export function formatDate(v: Date | string | number | null | undefined, timeZone?: string): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleDateString(LOCALE, { timeZone, month: '2-digit', day: '2-digit', year: 'numeric' });
}

/** Thursday, December 10, 2026 */
export function formatLongDate(v: Date | string | number | null | undefined, timeZone?: string): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleDateString(LOCALE, { timeZone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

/** 2:30 PM */
export function formatTime(v: Date | string | number | null | undefined, timeZone?: string): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleTimeString(LOCALE, { timeZone, hour: 'numeric', minute: '2-digit' });
}

/** 12/10/2026, 2:30 PM EST */
export function formatDateTime(v: Date | string | number | null | undefined, timeZone?: string): string {
  const d = toDate(v);
  if (!d) return '—';
  return d.toLocaleString(LOCALE, {
    timeZone,
    month: '2-digit',
    day: '2-digit',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: timeZone ? 'short' : undefined,
  });
}

/** "Thursday, December 10, 2026 · 9:00 AM – 12:00 PM EST" */
export function formatWindow(
  start: Date | string | number | null | undefined,
  end: Date | string | number | null | undefined,
  timeZone?: string
): string {
  const s = toDate(start);
  const e = toDate(end);
  if (!s) return '—';
  const day = formatLongDate(s, timeZone);
  const from = formatTime(s, timeZone);
  if (!e) return `${day} · ${from}`;
  const to = e.toLocaleTimeString(LOCALE, { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: timeZone ? 'short' : undefined });
  return `${day} · ${from} – ${to}`;
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function tzOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - instant.getTime();
}

/**
 * Wall-clock date + time in an IANA zone → UTC Date.
 * zonedTimeToUtc('2026-12-10', '09:00', 'America/Chicago') → 2026-12-10T15:00:00Z
 * Handles DST by re-checking the offset at the resulting instant.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, (m || 1) - 1, d || 1, hh || 0, mm || 0);
  const first = guess - tzOffsetMs(new Date(guess), timeZone);
  const second = guess - tzOffsetMs(new Date(first), timeZone);
  return new Date(second);
}

/** UTC instant → { date: 'YYYY-MM-DD', time: 'HH:mm' } as seen in `timeZone`. */
export function utcToZonedParts(v: Date | string | number, timeZone: string): { date: string; time: string } {
  const d = toDate(v) || new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '00';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}` };
}
