import { BRAND, CUSTOMER_TRACKER_STEPS, type JobStatus } from '@dropv-ops/shared';

/**
 * Responsive, table-based email layout with inline styles.
 * Works in Gmail, Outlook (desktop + web), Apple Mail and mobile clients.
 */

const C = BRAND.colors;
const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type InfoRow = { label: string; value: string };

export type LayoutOptions = {
  /** Hidden inbox preview text */
  preheader: string;
  /** Small label above the title, e.g. "Order DV-26-00012" */
  eyebrow?: string;
  title: string;
  /** Opening paragraph(s) — plain text, escaped */
  intro: string[];
  /** Current job status — renders the progress tracker when set */
  trackerStatus?: JobStatus;
  /** Highlight panel (e.g. delivery window) */
  highlight?: { label: string; value: string; sub?: string };
  /** Key/value rows (order #, address, …) */
  rows?: InfoRow[];
  /** Pre-rendered trusted HTML block (e.g. order items table) */
  extraHtml?: string;
  cta?: { label: string; url: string };
  secondaryLink?: { label: string; url: string };
  /** Small print under the CTA */
  note?: string;
};

function trackerHtml(status: JobStatus): string {
  const activeIdx = CUSTOMER_TRACKER_STEPS.findIndex((s) => s.statuses.includes(status));
  const completedAll = status === 'completed';
  const cells = CUSTOMER_TRACKER_STEPS.map((step, i) => {
    const done = completedAll || i < activeIdx;
    const current = !completedAll && i === activeIdx;
    const dotBg = done ? C.primary : current ? '#ffffff' : '#ffffff';
    const dotBorder = done || current ? C.primary : C.border;
    const dotColor = done ? '#ffffff' : current ? C.primary : '#9AA1AE';
    const labelColor = done || current ? C.ink : '#9AA1AE';
    const mark = done ? '&#10003;' : String(i + 1);
    return `<td align="center" valign="top" style="width:20%;padding:0 2px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr>
          <td align="center" valign="middle" width="28" height="28" style="width:28px;height:28px;border-radius:14px;background:${dotBg};border:2px solid ${dotBorder};font-family:${FONT};font-size:12px;font-weight:700;color:${dotColor};line-height:28px;">${mark}</td>
        </tr></table>
        <p style="margin:6px 0 0;font-family:${FONT};font-size:11px;line-height:14px;font-weight:${current ? 700 : 600};color:${labelColor};">${esc(step.label)}</p>
      </td>`;
  }).join('');
  const pct = completedAll
    ? 100
    : Math.max(0, Math.round((activeIdx / (CUSTOMER_TRACKER_STEPS.length - 1)) * 100));
  return `<tr><td style="padding:4px 32px 24px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:12px;"><tr>
      <td style="background:${C.border};height:4px;border-radius:2px;font-size:0;line-height:0;">
        <table role="presentation" width="${pct}%" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${C.primary};height:4px;border-radius:2px;font-size:0;line-height:0;">&nbsp;</td></tr></table>
      </td>
    </tr></table>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>${cells}</tr></table>
  </td></tr>`;
}

function rowsHtml(rows: InfoRow[]): string {
  const body = rows
    .filter((r) => r.value)
    .map(
      (r, i) => `<tr>
      <td style="padding:10px 0;${i ? `border-top:1px solid ${C.border};` : ''}font-family:${FONT};font-size:13px;color:${C.muted};width:38%;vertical-align:top;">${esc(r.label)}</td>
      <td style="padding:10px 0;${i ? `border-top:1px solid ${C.border};` : ''}font-family:${FONT};font-size:14px;color:${C.ink};font-weight:600;vertical-align:top;">${esc(r.value)}</td>
    </tr>`
    )
    .join('');
  return `<tr><td style="padding:0 32px 8px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border:1px solid ${C.border};border-radius:12px;padding:6px 18px;">
      ${body}
    </table>
  </td></tr>`;
}

function buttonHtml(label: string, url: string): string {
  return `<tr><td align="center" style="padding:20px 32px 8px;">
    <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${esc(url)}" style="height:48px;v-text-anchor:middle;width:280px;" arcsize="25%" stroke="f" fillcolor="${C.primary}"><w:anchorlock/><center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${esc(label)}</center></v:roundrect><![endif]-->
    <!--[if !mso]><!-- -->
    <a href="${esc(url)}" target="_blank" style="display:inline-block;background:${C.primary};color:#ffffff;font-family:${FONT};font-size:16px;font-weight:700;line-height:48px;text-decoration:none;padding:0 36px;border-radius:12px;mso-hide:all;">${esc(label)}</a>
    <!--<![endif]-->
  </td></tr>`;
}

export function renderLayout(o: LayoutOptions): string {
  const year = new Date().getFullYear();
  const logoUrl = process.env.EMAIL_LOGO_URL?.trim();
  const brandMark = logoUrl
    ? `<img src="${esc(logoUrl)}" alt="${esc(BRAND.name)}" height="32" style="display:block;height:32px;border:0;" />`
    : `<span style="font-family:${FONT};font-size:24px;font-weight:800;letter-spacing:-0.5px;color:#ffffff;">drop<span style="color:${C.primary};">V</span></span>`;

  const intro = o.intro
    .map(
      (p) =>
        `<p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:24px;color:#3A404C;">${esc(p)}</p>`
    )
    .join('');

  const highlight = o.highlight
    ? `<tr><td style="padding:0 32px 20px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FFF4EC;border-left:4px solid ${C.primary};border-radius:10px;">
          <tr><td style="padding:16px 20px;">
            <p style="margin:0 0 4px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.primaryDark};">${esc(o.highlight.label)}</p>
            <p style="margin:0;font-family:${FONT};font-size:18px;line-height:26px;font-weight:700;color:${C.ink};">${esc(o.highlight.value)}</p>
            ${o.highlight.sub ? `<p style="margin:4px 0 0;font-family:${FONT};font-size:13px;color:${C.muted};">${esc(o.highlight.sub)}</p>` : ''}
          </td></tr>
        </table>
      </td></tr>`
    : '';

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${esc(o.title)}</title>
  <!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
  <style>
    @media only screen and (max-width:620px){
      .container{width:100% !important;border-radius:0 !important;}
      .px{padding-left:20px !important;padding-right:20px !important;}
      h1{font-size:24px !important;line-height:30px !important;}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${C.surface};-webkit-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(o.preheader)}&#8199;&#65279;&#847;&#8199;&#65279;&#847;&#8199;&#65279;&#847;</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.surface};">
    <tr><td align="center" style="padding:28px 12px;">
      <table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 1px 3px rgba(20,22,26,0.06);">
        <tr><td style="background:${C.ink};padding:22px 32px;" class="px">${brandMark}</td></tr>
        <tr><td style="background:${C.primary};height:4px;font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td class="px" style="padding:32px 32px 8px;">
          ${o.eyebrow ? `<p style="margin:0 0 8px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.primary};">${esc(o.eyebrow)}</p>` : ''}
          <h1 style="margin:0 0 16px;font-family:${FONT};font-size:28px;line-height:34px;font-weight:800;color:${C.ink};letter-spacing:-0.3px;">${esc(o.title)}</h1>
          ${intro}
        </td></tr>
        ${o.trackerStatus ? trackerHtml(o.trackerStatus) : ''}
        ${highlight}
        ${o.rows?.length ? rowsHtml(o.rows) : ''}
        ${o.extraHtml ? `<tr><td class="px" style="padding:8px 32px;">${o.extraHtml}</td></tr>` : ''}
        ${o.cta ? buttonHtml(o.cta.label, o.cta.url) : ''}
        ${
          o.secondaryLink
            ? `<tr><td align="center" style="padding:4px 32px 8px;"><a href="${esc(o.secondaryLink.url)}" style="font-family:${FONT};font-size:14px;color:${C.primaryDark};font-weight:600;text-decoration:underline;">${esc(o.secondaryLink.label)}</a></td></tr>`
            : ''
        }
        ${o.note ? `<tr><td class="px" align="center" style="padding:8px 32px 0;"><p style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted};">${esc(o.note)}</p></td></tr>` : ''}
        <tr><td class="px" style="padding:28px 32px 32px;">
          <p style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;color:#3A404C;">Thanks,<br/><strong style="color:${C.ink};">The ${esc(BRAND.name)} Team</strong></p>
        </td></tr>
        <tr><td class="px" style="background:${C.surface};border-top:1px solid ${C.border};padding:20px 32px;">
          <p style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted};">
            Questions? Reply to this email or contact us at
            <a href="mailto:${esc(BRAND.supportEmail)}" style="color:${C.primaryDark};text-decoration:none;font-weight:600;">${esc(BRAND.supportEmail)}</a>
            · ${esc(BRAND.supportPhone)}
          </p>
          <p style="margin:0;font-family:${FONT};font-size:11px;line-height:17px;color:#9AA1AE;">
            You're receiving this transactional email about your ${esc(BRAND.name)} order.<br/>
            &copy; ${year} ${esc(BRAND.name)} · ${esc(BRAND.address)}
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/** Order line items + totals table (trusted HTML for `extraHtml`). */
export function orderTableHtml(
  items: { name: string; qty: number; total: string }[],
  totals: { label: string; value: string; strong?: boolean }[]
): string {
  const lines = items
    .map(
      (it) => `<tr>
      <td style="padding:10px 0;border-bottom:1px solid ${C.border};font-family:${FONT};font-size:14px;color:${C.ink};">${esc(it.name)}${it.qty > 1 ? ` <span style="color:${C.muted};">× ${it.qty}</span>` : ''}</td>
      <td align="right" style="padding:10px 0;border-bottom:1px solid ${C.border};font-family:${FONT};font-size:14px;color:${C.ink};white-space:nowrap;">${esc(it.total)}</td>
    </tr>`
    )
    .join('');
  const sums = totals
    .map(
      (t) => `<tr>
      <td style="padding:${t.strong ? '12px' : '6px'} 0 0;font-family:${FONT};font-size:${t.strong ? 16 : 13}px;color:${t.strong ? C.ink : C.muted};font-weight:${t.strong ? 800 : 500};">${esc(t.label)}</td>
      <td align="right" style="padding:${t.strong ? '12px' : '6px'} 0 0;font-family:${FONT};font-size:${t.strong ? 16 : 13}px;color:${C.ink};font-weight:${t.strong ? 800 : 600};white-space:nowrap;">${esc(t.value)}</td>
    </tr>`
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
    <tr><td colspan="2" style="padding:0 0 4px;font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.muted};">Order summary</td></tr>
    ${lines}${sums}
  </table>`;
}
