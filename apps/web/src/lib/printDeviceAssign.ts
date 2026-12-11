export type DeviceAssignPrintCustomer = {
  name?: string;
  phone?: string;
  addressLine?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  zip?: string;
} | null;

export function formatDeviceAssignLocation(customer?: DeviceAssignPrintCustomer): string {
  if (!customer) return '';
  const city = String(customer.city || '').trim();
  const stateZip = [customer.state, customer.zip]
    .map((p) => String(p || '').trim())
    .filter(Boolean)
    .join(' ');
  const cityLine = [city, stateZip].filter(Boolean).join(', ');
  if (cityLine) return cityLine;
  return String(customer.addressLine || '').trim();
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function display(value?: string | null) {
  const trimmed = String(value || '').trim();
  return trimmed || '—';
}

export function printDeviceAssignSlip(opts: {
  jobNumber?: string;
  customerName?: string;
  customerPhone?: string;
  location?: string;
  boxType?: string;
  boxColor?: string;
  boxSerial?: string;
  tabletSerial?: string;
}) {
  const rows = [
    ['Customer name', display(opts.customerName)],
    ['Customer phone', display(opts.customerPhone)],
    ['Location', display(opts.location)],
    ['Box type', display(opts.boxType)],
    ['Box color', display(opts.boxColor)],
    ['Box serial number', display(opts.boxSerial)],
    ['Tablet serial number', display(opts.tabletSerial)],
  ];
  const title = opts.jobNumber
    ? `Device Assign — ${opts.jobNumber}`
    : 'Device Assign';
  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A6; margin: 10mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #111;
      font-family: 'DM Sans', system-ui, sans-serif;
    }
    .slip {
      border: 2px solid #111;
      padding: 18px 20px 16px;
    }
    .brand {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
    }
    h1 {
      margin: 6px 0 4px;
      font-size: 22px;
      line-height: 1.15;
    }
    .job {
      margin: 0 0 14px;
      color: #444;
      font-size: 13px;
    }
    dl {
      margin: 0;
      display: grid;
      gap: 10px;
    }
    .row {
      display: grid;
      gap: 2px;
      padding-top: 8px;
      border-top: 1px solid #d7d7d7;
    }
    dt {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: #555;
    }
    dd {
      margin: 0;
      font-size: 18px;
      font-weight: 700;
      word-break: break-word;
    }
  </style>
</head>
<body>
  <div class="slip">
    <div class="brand">dropV</div>
    <h1>Device Assign</h1>
    ${opts.jobNumber ? `<p class="job">Job ${escapeHtml(opts.jobNumber)}</p>` : ''}
    <dl>
      ${rows
        .map(
          ([label, value]) =>
            `<div class="row"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`
        )
        .join('')}
    </dl>
  </div>
</body>
</html>`;

  const popup = window.open('', '_blank', 'width=560,height=760');
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    const printNow = () => {
      popup.print();
    };
    if (popup.document.readyState === 'complete') {
      window.setTimeout(printNow, 50);
    } else {
      popup.onload = printNow;
    }
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  const win = iframe.contentWindow;
  const cleanup = () => iframe.remove();
  win?.addEventListener('afterprint', cleanup);
  window.setTimeout(() => {
    win?.focus();
    win?.print();
  }, 50);
  window.setTimeout(cleanup, 60_000);
}
