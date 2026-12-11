import { BRAND } from '@dropv-ops/shared';

function icsDate(d: Date) {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function escapeIcs(s: string) {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

/** Minimal RFC 5545 calendar invite for the delivery window */
export function deliveryIcs(opts: {
  uid: string;
  start: Date;
  end: Date;
  jobNumber: string;
  address: string;
}): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${BRAND.name}//Ops//EN`,
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${opts.uid}@${BRAND.website.replace(/^https?:\/\//, '')}`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(opts.start)}`,
    `DTEND:${icsDate(opts.end)}`,
    `SUMMARY:${escapeIcs(`${BRAND.productName} delivery (${opts.jobNumber})`)}`,
    `LOCATION:${escapeIcs(opts.address)}`,
    `DESCRIPTION:${escapeIcs(`Your ${BRAND.productName} delivery window. Questions: ${BRAND.supportEmail}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
