/**
 * US (NANP) phone numbers.
 *
 * Accepts: (555) 123-4567 · 555-123-4567 · 5551234567 · +1 555 123 4567 · 1-555-123-4567
 * Stored as E.164: +15551234567
 */

function digitsOnly(raw: string): string {
  return String(raw || '').replace(/\D/g, '');
}

/** 10-digit national number or null */
function nationalDigits(raw: string): string | null {
  let digits = digitsOnly(raw);
  if (!digits) return null;
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  // NANP: area code and exchange cannot start with 0 or 1
  if (digits[0] === '0' || digits[0] === '1') return null;
  if (digits[3] === '0' || digits[3] === '1') return null;
  return digits;
}

/** Normalize to E.164 (+1XXXXXXXXXX) or null if invalid. */
export function normalizeUsPhone(raw: string): string | null {
  const digits = nationalDigits(raw);
  return digits ? `+1${digits}` : null;
}

export function isValidUsPhone(raw: string): boolean {
  return normalizeUsPhone(raw) != null;
}

/** US has no separate mobile prefix — mobiles and landlines share the format. */
export const normalizeUsMobile = normalizeUsPhone;
export const isValidUsMobile = isValidUsPhone;

/** Pretty display, e.g. +15551234567 → "(555) 123-4567". */
export function formatUsPhoneDisplay(raw: string): string {
  const e164 = normalizeUsPhone(raw);
  if (!e164) return String(raw || '').trim();
  const n = e164.slice(2);
  return `(${n.slice(0, 3)}) ${n.slice(3, 6)}-${n.slice(6)}`;
}

export const US_PHONE_HINT = 'Enter a valid US phone number, e.g. (555) 123-4567';
export const US_MOBILE_HINT = US_PHONE_HINT;
export const US_PHONE_PLACEHOLDER = '(555) 123-4567';
