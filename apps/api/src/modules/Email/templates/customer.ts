import { BRAND, formatUsd, type JobStatus } from '@dropv-ops/shared';
import { orderTableHtml, renderLayout, type InfoRow } from './layout';

/** Every customer-facing email the platform sends, in lifecycle order. */
export const CUSTOMER_EMAIL_EVENTS = [
  'order_received',
  'order_confirmed',
  'box_prep_started',
  'mechanical_complete',
  'hardware_complete',
  'box_ready_pick_time',
  'delivery_scheduled',
  'out_for_delivery',
  'delivery_failed',
  'delivered_sign',
  'signature_reminder',
  'completed',
  'payment_link',
] as const;
export type CustomerEmailEvent = (typeof CUSTOMER_EMAIL_EVENTS)[number];

export const CUSTOMER_EMAIL_LABELS: Record<CustomerEmailEvent, { label: string; when: string }> = {
  order_received: { label: 'Order received', when: 'A website or manual order is created' },
  order_confirmed: { label: 'Order confirmed', when: 'Job moves to Order Confirmed' },
  box_prep_started: { label: 'Box preparation started', when: 'Job moves to Mechanical' },
  mechanical_complete: { label: 'Mechanical complete', when: 'Job moves to Hardware' },
  hardware_complete: { label: 'Hardware complete', when: 'Job moves to Software' },
  box_ready_pick_time: {
    label: 'Box ready — choose delivery time',
    when: 'Delivery slots are proposed to the customer',
  },
  delivery_scheduled: { label: 'Delivery scheduled', when: 'Delivery date & time is confirmed' },
  out_for_delivery: { label: 'Out for delivery', when: 'Job moves to Out for Delivery' },
  delivery_failed: {
    label: 'Delivery attempt / reschedule',
    when: 'A delivery attempt fails or is rescheduled',
  },
  delivered_sign: { label: 'Delivered — please sign', when: 'Job moves to Delivered' },
  signature_reminder: { label: 'Signature reminder', when: '48 hours after delivery if unsigned' },
  completed: { label: 'Completed — thank you', when: 'Customer signs the acknowledgement' },
  payment_link: { label: 'Payment link', when: 'Staff sends a payment link' },
};

/** Everything a template may need — built from the job by email.service */
export type CustomerEmailContext = {
  firstName: string;
  jobNumber: string;
  status: JobStatus;
  productName: string;
  items: { name: string; qty: number; lineTotal: number }[];
  subtotal: number;
  discount: number;
  shipping: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  amountPaid: number;
  paymentStatus: string;
  address: string;
  timezoneLabel: string;
  /** Confirmed delivery window, already formatted in the customer's timezone */
  windowLabel?: string;
  /** Proposed slots, formatted */
  slotLabels?: string[];
  scheduleUrl?: string;
  signUrl?: string;
  paymentUrl?: string;
  driverName?: string;
  driverPhone?: string;
  carrier?: string;
  trackingNumber?: string;
  reason?: string;
  deliveredAtLabel?: string;
  signedByName?: string;
  signedAtLabel?: string;
  boxSerial?: string;
};

export type RenderedEmail = { subject: string; html: string; text: string };

function orderBlock(ctx: CustomerEmailContext): string {
  const totals: { label: string; value: string; strong?: boolean }[] = [
    { label: 'Subtotal', value: formatUsd(ctx.subtotal) },
  ];
  if (ctx.discount > 0) totals.push({ label: 'Discount', value: `−${formatUsd(ctx.discount)}` });
  totals.push({ label: 'Shipping', value: ctx.shipping > 0 ? formatUsd(ctx.shipping) : 'Free' });
  totals.push({
    label: ctx.taxRate > 0 ? `Sales tax (${ctx.taxRate}%)` : 'Sales tax',
    value: formatUsd(ctx.taxAmount),
  });
  totals.push({ label: 'Total', value: formatUsd(ctx.total), strong: true });
  return orderTableHtml(
    ctx.items.map((i) => ({ name: i.name, qty: i.qty, total: formatUsd(i.lineTotal) })),
    totals
  );
}

function baseRows(ctx: CustomerEmailContext): InfoRow[] {
  return [
    { label: 'Order number', value: ctx.jobNumber },
    { label: 'Product', value: ctx.productName },
  ];
}

function text(lines: (string | undefined | false)[]): string {
  return [...lines.filter(Boolean), '', `— The ${BRAND.name} Team`, BRAND.supportEmail].join('\n');
}

type Builder = (ctx: CustomerEmailContext) => RenderedEmail;

const builders: Record<CustomerEmailEvent, Builder> = {
  order_received: (ctx) => ({
    subject: `We received your ${BRAND.name} order ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: `Thanks for your order! We'll confirm the details shortly.`,
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Thanks — we got your order!',
      intro: [
        `Hi ${ctx.firstName},`,
        `Thank you for choosing ${BRAND.name}. We've received your order and our team is reviewing the details. You'll get another email as soon as it's confirmed.`,
      ],
      trackerStatus: 'order_received',
      rows: [...baseRows(ctx), { label: 'Deliver to', value: ctx.address }],
      extraHtml: orderBlock(ctx),
      note: 'We will email you at every step — from box preparation to delivery.',
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `We received your ${BRAND.name} order ${ctx.jobNumber}. We'll email you once it's confirmed.`,
      `Total: ${formatUsd(ctx.total)}`,
      `Deliver to: ${ctx.address}`,
    ]),
  }),

  order_confirmed: (ctx) => ({
    subject: `Your order ${ctx.jobNumber} is confirmed`,
    html: renderLayout({
      preheader: `Your ${BRAND.productName} is going into preparation.`,
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Your order is confirmed',
      intro: [
        `Hi ${ctx.firstName},`,
        `Great news — your order is confirmed. Next, our technicians will build and test your ${BRAND.productName} in three stages: mechanical, hardware and software. We'll keep you posted.`,
      ],
      trackerStatus: 'order_confirmed',
      rows: [
        ...baseRows(ctx),
        { label: 'Deliver to', value: ctx.address },
        {
          label: 'Payment',
          value:
            ctx.paymentStatus === 'paid'
              ? 'Paid in full'
              : ctx.paymentStatus === 'partial'
                ? `Deposit received (${formatUsd(ctx.amountPaid)})`
                : 'Pending',
        },
      ],
      extraHtml: orderBlock(ctx),
      cta: ctx.paymentUrl && ctx.paymentStatus !== 'paid'
        ? { label: 'Complete payment', url: ctx.paymentUrl }
        : undefined,
      note:
        ctx.paymentUrl && ctx.paymentStatus !== 'paid'
          ? 'Payment must be completed before your box ships.'
          : undefined,
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Your order ${ctx.jobNumber} is confirmed. We're now preparing your ${BRAND.productName}.`,
      ctx.paymentUrl && ctx.paymentStatus !== 'paid' && `Complete payment: ${ctx.paymentUrl}`,
    ]),
  }),

  box_prep_started: (ctx) => ({
    subject: `We've started building your ${BRAND.productName}`,
    html: renderLayout({
      preheader: 'Step 1 of 3: mechanical assembly and finishing.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Your box is being built',
      intro: [
        `Hi ${ctx.firstName},`,
        `Our team has started preparing your ${BRAND.productName}. First up is mechanical: the box structure, lockers, rubber seals, vents and paint finish — all inspected by our QA team.`,
      ],
      trackerStatus: 'box_mechanical',
      highlight: { label: 'Now', value: 'Mechanical assembly & QA', sub: 'Next: hardware and electronics' },
      rows: baseRows(ctx),
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `We've started building your ${BRAND.productName} (order ${ctx.jobNumber}). Current step: mechanical assembly & QA.`,
    ]),
  }),

  mechanical_complete: (ctx) => ({
    subject: `Update: mechanical work complete on ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: 'Step 2 of 3: electronics, sensors and connectivity testing.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Mechanical work is done',
      intro: [
        `Hi ${ctx.firstName},`,
        `Your box passed mechanical QA. Our hardware engineers are now installing and testing the electronics — every wire, locker, door, package sensor, scanner, camera and Wi-Fi antenna is checked.`,
      ],
      trackerStatus: 'box_hardware',
      highlight: { label: 'Now', value: 'Hardware setup & testing', sub: 'Next: software and app setup' },
      rows: baseRows(ctx),
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Mechanical work on order ${ctx.jobNumber} is complete. We're now setting up and testing the hardware.`,
    ]),
  }),

  hardware_complete: (ctx) => ({
    subject: `Update: hardware tested on ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: 'Step 3 of 3: app installation and final checks.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Hardware is tested — almost there',
      intro: [
        `Hi ${ctx.firstName},`,
        `All hardware checks passed. In the final step we install the ${BRAND.name} app and verify door control from the app, parcel detection, one-time codes (OTP) and PIN access.`,
      ],
      trackerStatus: 'box_software',
      highlight: { label: 'Now', value: 'Software setup & final checks', sub: 'Next: we schedule your delivery' },
      rows: baseRows(ctx),
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Hardware on order ${ctx.jobNumber} is tested. We're doing the final software setup now.`,
    ]),
  }),

  box_ready_pick_time: (ctx) => ({
    subject: `Your ${BRAND.productName} is ready — choose a delivery time`,
    html: renderLayout({
      preheader: 'Pick a delivery window that works for you.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Your box is ready for delivery!',
      intro: [
        `Hi ${ctx.firstName},`,
        `Your ${BRAND.productName} passed every check and is ready to go. Please choose the delivery window that works best for you${ctx.slotLabels?.length ? ' from the options below' : ''}.`,
      ],
      trackerStatus: 'box_ready',
      rows: [
        ...(ctx.slotLabels || []).map((s, i) => ({ label: `Option ${i + 1}`, value: s })),
        { label: 'Deliver to', value: ctx.address },
      ],
      cta: ctx.scheduleUrl ? { label: 'Choose delivery time', url: ctx.scheduleUrl } : undefined,
      note: `Times are shown in ${ctx.timezoneLabel}. None of these work? Use the link to request another time, or simply reply to this email.`,
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Your ${BRAND.productName} (order ${ctx.jobNumber}) is ready. Choose a delivery time:`,
      ...(ctx.slotLabels || []).map((s, i) => `  Option ${i + 1}: ${s}`),
      ctx.scheduleUrl && `Choose here: ${ctx.scheduleUrl}`,
    ]),
  }),

  delivery_scheduled: (ctx) => ({
    subject: `Delivery confirmed: ${ctx.windowLabel || ctx.jobNumber}`,
    html: renderLayout({
      preheader: `We'll see you ${ctx.windowLabel || 'soon'}.`,
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Your delivery is scheduled',
      intro: [
        `Hi ${ctx.firstName},`,
        `Your delivery date and time are confirmed. We've attached a calendar invite so you don't miss it. Please make sure someone 18+ is available to receive the box.`,
      ],
      trackerStatus: 'delivery_scheduled',
      highlight: { label: 'Delivery window', value: ctx.windowLabel || 'To be confirmed', sub: ctx.timezoneLabel },
      rows: [...baseRows(ctx), { label: 'Deliver to', value: ctx.address }],
      secondaryLink: ctx.scheduleUrl ? { label: 'Need to reschedule?', url: ctx.scheduleUrl } : undefined,
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Delivery for order ${ctx.jobNumber} is confirmed: ${ctx.windowLabel} (${ctx.timezoneLabel}).`,
      `Address: ${ctx.address}`,
      ctx.scheduleUrl && `Reschedule: ${ctx.scheduleUrl}`,
    ]),
  }),

  out_for_delivery: (ctx) => ({
    subject: `Your ${BRAND.productName} is out for delivery`,
    html: renderLayout({
      preheader: `Arriving ${ctx.windowLabel || 'today'}.`,
      eyebrow: `Order ${ctx.jobNumber}`,
      title: "It's on the way!",
      intro: [
        `Hi ${ctx.firstName},`,
        `Your ${BRAND.productName} is out for delivery. Our team will contact you on arrival.`,
      ],
      trackerStatus: 'out_for_delivery',
      highlight: { label: 'Expected', value: ctx.windowLabel || 'Today', sub: ctx.timezoneLabel },
      rows: [
        { label: 'Order number', value: ctx.jobNumber },
        { label: 'Driver', value: ctx.driverName || '' },
        { label: 'Driver phone', value: ctx.driverPhone || '' },
        { label: 'Carrier', value: ctx.carrier || '' },
        { label: 'Tracking #', value: ctx.trackingNumber || '' },
        { label: 'Deliver to', value: ctx.address },
      ],
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Order ${ctx.jobNumber} is out for delivery. Expected: ${ctx.windowLabel || 'today'}.`,
      ctx.driverName && `Driver: ${ctx.driverName}${ctx.driverPhone ? ` (${ctx.driverPhone})` : ''}`,
      ctx.trackingNumber && `Tracking: ${ctx.carrier || ''} ${ctx.trackingNumber}`,
    ]),
  }),

  delivery_failed: (ctx) => ({
    subject: `We need to reschedule your delivery (${ctx.jobNumber})`,
    html: renderLayout({
      preheader: "Let's find a new time for your delivery.",
      eyebrow: `Order ${ctx.jobNumber}`,
      title: "Let's find a new delivery time",
      intro: [
        `Hi ${ctx.firstName},`,
        `We weren't able to complete your delivery as planned${ctx.reason ? `: ${ctx.reason}` : '.'} No worries — please pick a new time and we'll be right there.`,
      ],
      trackerStatus: 'box_ready',
      rows: [...baseRows(ctx), { label: 'Deliver to', value: ctx.address }],
      cta: ctx.scheduleUrl ? { label: 'Pick a new time', url: ctx.scheduleUrl } : undefined,
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `We need to reschedule delivery for order ${ctx.jobNumber}.${ctx.reason ? ` Reason: ${ctx.reason}` : ''}`,
      ctx.scheduleUrl && `Pick a new time: ${ctx.scheduleUrl}`,
    ]),
  }),

  delivered_sign: (ctx) => ({
    subject: `Delivered! Please confirm receipt of order ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: 'One last step: sign to confirm you received your box.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Your box has been delivered',
      intro: [
        `Hi ${ctx.firstName},`,
        `Your ${BRAND.productName} was delivered${ctx.deliveredAtLabel ? ` on ${ctx.deliveredAtLabel}` : ''}. Please take a moment to sign and confirm you received it in good condition — it only takes a minute.`,
      ],
      trackerStatus: 'delivered',
      rows: [
        ...baseRows(ctx),
        { label: 'Box serial', value: ctx.boxSerial || '' },
        { label: 'Delivered to', value: ctx.address },
      ],
      cta: ctx.signUrl ? { label: 'Sign & acknowledge', url: ctx.signUrl } : undefined,
      note: 'Something wrong with your delivery? Reply to this email before signing and we will make it right.',
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Order ${ctx.jobNumber} was delivered. Please sign to confirm receipt:`,
      ctx.signUrl,
    ]),
  }),

  signature_reminder: (ctx) => ({
    subject: `Reminder: please confirm receipt of order ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: "We still need your signature to complete your order.",
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Quick reminder — please sign',
      intro: [
        `Hi ${ctx.firstName},`,
        `We haven't received your delivery acknowledgement yet. Please sign to confirm you received your ${BRAND.productName} so we can close out your order.`,
      ],
      trackerStatus: 'delivered',
      rows: baseRows(ctx),
      cta: ctx.signUrl ? { label: 'Sign & acknowledge', url: ctx.signUrl } : undefined,
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Reminder: please sign to confirm receipt of order ${ctx.jobNumber}:`,
      ctx.signUrl,
    ]),
  }),

  completed: (ctx) => ({
    subject: `Welcome to ${BRAND.name}! Order ${ctx.jobNumber} is complete`,
    html: renderLayout({
      preheader: 'Your signed delivery receipt is attached.',
      eyebrow: `Order ${ctx.jobNumber}`,
      title: `Welcome to ${BRAND.name}!`,
      intro: [
        `Hi ${ctx.firstName},`,
        `Thank you for confirming your delivery — your order is complete. Your signed delivery receipt is attached for your records.`,
        `Download the ${BRAND.name} app to open your box, create PINs and one-time codes for couriers, and get notified the moment a parcel arrives.`,
      ],
      trackerStatus: 'completed',
      rows: [
        ...baseRows(ctx),
        { label: 'Box serial', value: ctx.boxSerial || '' },
        { label: 'Signed by', value: ctx.signedByName || '' },
        { label: 'Signed on', value: ctx.signedAtLabel || '' },
      ],
      cta: { label: `Get started with ${BRAND.name}`, url: BRAND.website },
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Thanks for confirming your delivery. Order ${ctx.jobNumber} is complete. Your signed receipt is attached.`,
    ]),
  }),

  payment_link: (ctx) => ({
    subject: `Your ${BRAND.name} payment link — ${ctx.jobNumber}`,
    html: renderLayout({
      preheader: `Secure payment for order ${ctx.jobNumber}.`,
      eyebrow: `Order ${ctx.jobNumber}`,
      title: 'Complete your payment',
      intro: [
        `Hi ${ctx.firstName},`,
        `Please use the secure link below to complete payment for your order. Payments are processed by Stripe.`,
      ],
      trackerStatus: ctx.status,
      highlight: {
        label: 'Amount due',
        value: formatUsd(Math.max(0, ctx.total - ctx.amountPaid)),
        sub: ctx.amountPaid > 0 ? `Order total ${formatUsd(ctx.total)} · paid ${formatUsd(ctx.amountPaid)}` : undefined,
      },
      rows: baseRows(ctx),
      cta: ctx.paymentUrl ? { label: 'Pay securely', url: ctx.paymentUrl } : undefined,
      note: 'This link expires after 24 hours. Ask us for a new one anytime.',
    }),
    text: text([
      `Hi ${ctx.firstName},`,
      `Complete payment for order ${ctx.jobNumber}: ${ctx.paymentUrl}`,
    ]),
  }),
};

export function renderCustomerEmail(
  event: CustomerEmailEvent,
  ctx: CustomerEmailContext
): RenderedEmail {
  return builders[event](ctx);
}

/** Sample data for previews */
export function sampleEmailContext(status: JobStatus = 'order_confirmed'): CustomerEmailContext {
  const now = new Date();
  return {
    firstName: 'Jordan',
    jobNumber: `DV-${String(now.getFullYear()).slice(-2)}-00042`,
    status,
    productName: `${BRAND.productName} Max · Matte Black`,
    items: [
      { name: `${BRAND.productName} Max`, qty: 1, lineTotal: 1499 },
      { name: 'Package detection sensor', qty: 1, lineTotal: 149 },
    ],
    subtotal: 1648,
    discount: 100,
    shipping: 0,
    taxRate: 8.875,
    taxAmount: 137.39,
    total: 1685.39,
    amountPaid: 500,
    paymentStatus: 'partial',
    address: '120 Hudson St, Apt 4B, New York, NY 10013',
    timezoneLabel: 'Eastern Time (ET)',
    windowLabel: 'Tuesday, December 15, 2026 · 9:00 AM – 12:00 PM EST',
    slotLabels: [
      'Tuesday, December 15, 2026 · 9:00 AM – 12:00 PM EST',
      'Wednesday, December 16, 2026 · 1:00 PM – 4:00 PM EST',
      'Friday, December 18, 2026 · 9:00 AM – 12:00 PM EST',
    ],
    scheduleUrl: `${BRAND.website}/p/schedule/sample`,
    signUrl: `${BRAND.website}/p/sign/sample`,
    paymentUrl: 'https://checkout.stripe.com/c/pay/sample',
    driverName: 'Alex Rivera',
    driverPhone: '(555) 201-3344',
    reason: 'no one was available to receive the box',
    deliveredAtLabel: 'December 15, 2026 at 10:42 AM EST',
    signedByName: 'Jordan Lee',
    signedAtLabel: '12/15/2026, 11:05 AM EST',
    boxSerial: 'DVB-2026-00871',
  };
}
