/** US states + DC with a default IANA timezone (largest population zone). */
export const US_STATES = [
  { code: 'AL', name: 'Alabama', tz: 'America/Chicago' },
  { code: 'AK', name: 'Alaska', tz: 'America/Anchorage' },
  { code: 'AZ', name: 'Arizona', tz: 'America/Phoenix' },
  { code: 'AR', name: 'Arkansas', tz: 'America/Chicago' },
  { code: 'CA', name: 'California', tz: 'America/Los_Angeles' },
  { code: 'CO', name: 'Colorado', tz: 'America/Denver' },
  { code: 'CT', name: 'Connecticut', tz: 'America/New_York' },
  { code: 'DE', name: 'Delaware', tz: 'America/New_York' },
  { code: 'DC', name: 'District of Columbia', tz: 'America/New_York' },
  { code: 'FL', name: 'Florida', tz: 'America/New_York' },
  { code: 'GA', name: 'Georgia', tz: 'America/New_York' },
  { code: 'HI', name: 'Hawaii', tz: 'Pacific/Honolulu' },
  { code: 'ID', name: 'Idaho', tz: 'America/Boise' },
  { code: 'IL', name: 'Illinois', tz: 'America/Chicago' },
  { code: 'IN', name: 'Indiana', tz: 'America/Indiana/Indianapolis' },
  { code: 'IA', name: 'Iowa', tz: 'America/Chicago' },
  { code: 'KS', name: 'Kansas', tz: 'America/Chicago' },
  { code: 'KY', name: 'Kentucky', tz: 'America/New_York' },
  { code: 'LA', name: 'Louisiana', tz: 'America/Chicago' },
  { code: 'ME', name: 'Maine', tz: 'America/New_York' },
  { code: 'MD', name: 'Maryland', tz: 'America/New_York' },
  { code: 'MA', name: 'Massachusetts', tz: 'America/New_York' },
  { code: 'MI', name: 'Michigan', tz: 'America/Detroit' },
  { code: 'MN', name: 'Minnesota', tz: 'America/Chicago' },
  { code: 'MS', name: 'Mississippi', tz: 'America/Chicago' },
  { code: 'MO', name: 'Missouri', tz: 'America/Chicago' },
  { code: 'MT', name: 'Montana', tz: 'America/Denver' },
  { code: 'NE', name: 'Nebraska', tz: 'America/Chicago' },
  { code: 'NV', name: 'Nevada', tz: 'America/Los_Angeles' },
  { code: 'NH', name: 'New Hampshire', tz: 'America/New_York' },
  { code: 'NJ', name: 'New Jersey', tz: 'America/New_York' },
  { code: 'NM', name: 'New Mexico', tz: 'America/Denver' },
  { code: 'NY', name: 'New York', tz: 'America/New_York' },
  { code: 'NC', name: 'North Carolina', tz: 'America/New_York' },
  { code: 'ND', name: 'North Dakota', tz: 'America/Chicago' },
  { code: 'OH', name: 'Ohio', tz: 'America/New_York' },
  { code: 'OK', name: 'Oklahoma', tz: 'America/Chicago' },
  { code: 'OR', name: 'Oregon', tz: 'America/Los_Angeles' },
  { code: 'PA', name: 'Pennsylvania', tz: 'America/New_York' },
  { code: 'RI', name: 'Rhode Island', tz: 'America/New_York' },
  { code: 'SC', name: 'South Carolina', tz: 'America/New_York' },
  { code: 'SD', name: 'South Dakota', tz: 'America/Chicago' },
  { code: 'TN', name: 'Tennessee', tz: 'America/Chicago' },
  { code: 'TX', name: 'Texas', tz: 'America/Chicago' },
  { code: 'UT', name: 'Utah', tz: 'America/Denver' },
  { code: 'VT', name: 'Vermont', tz: 'America/New_York' },
  { code: 'VA', name: 'Virginia', tz: 'America/New_York' },
  { code: 'WA', name: 'Washington', tz: 'America/Los_Angeles' },
  { code: 'WV', name: 'West Virginia', tz: 'America/New_York' },
  { code: 'WI', name: 'Wisconsin', tz: 'America/Chicago' },
  { code: 'WY', name: 'Wyoming', tz: 'America/Denver' },
] as const;

export type UsStateCode = (typeof US_STATES)[number]['code'];
export const US_STATE_CODES = US_STATES.map((s) => s.code) as UsStateCode[];
export const DEFAULT_TIMEZONE = 'America/New_York';

export function findUsState(input: string | null | undefined) {
  const v = String(input || '').trim().toLowerCase();
  if (!v) return null;
  return US_STATES.find((s) => s.code.toLowerCase() === v || s.name.toLowerCase() === v) || null;
}

export function timezoneForState(input: string | null | undefined): string {
  return findUsState(input)?.tz || DEFAULT_TIMEZONE;
}

/** 5-digit or ZIP+4 */
export function isValidZip(zip: string | null | undefined): boolean {
  return /^\d{5}(-\d{4})?$/.test(String(zip || '').trim());
}

export const US_TIMEZONES = [
  { tz: 'America/New_York', label: 'Eastern (ET)' },
  { tz: 'America/Chicago', label: 'Central (CT)' },
  { tz: 'America/Denver', label: 'Mountain (MT)' },
  { tz: 'America/Phoenix', label: 'Arizona (MST)' },
  { tz: 'America/Los_Angeles', label: 'Pacific (PT)' },
  { tz: 'America/Anchorage', label: 'Alaska (AKT)' },
  { tz: 'Pacific/Honolulu', label: 'Hawaii (HT)' },
] as const;
