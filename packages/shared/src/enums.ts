export const LEAD_STAGES = [
  'new',
  'contacted',
  'follow_up',
  'confirmed',
  'lost',
] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_SOURCES = [
  'website',
  'facebook',
  'instagram',
  'tiktok',
  'whatsapp',
  'google',
  'youtube',
  'referral',
  'walk_in',
  'phone_call',
  'email',
  'social',
  'other',
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  website: 'Website',
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  whatsapp: 'WhatsApp',
  google: 'Google',
  youtube: 'YouTube',
  referral: 'Referral',
  walk_in: 'Walk-in',
  phone_call: 'Phone call',
  email: 'Email',
  social: 'Social (other)',
  other: 'Other',
};

/**
 * dropV job (order) pipeline — strictly linear:
 * Order → Confirmation → Box prep (Mechanical → Hardware → Software) → Box ready →
 * Delivery scheduled → Out for delivery → Delivered (awaiting signature) → Completed.
 */
export const JOB_STATUSES = [
  'order_received',
  'order_confirmed',
  'box_mechanical',
  'box_hardware',
  'box_software',
  'box_ready',
  'delivery_scheduled',
  'out_for_delivery',
  'delivered',
  'completed',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

/** Stages that make up box preparation */
export const BOX_PREP_STATUSES: readonly JobStatus[] = [
  'box_mechanical',
  'box_hardware',
  'box_software',
];

/** Where a job came from */
export const ORDER_SOURCES = ['website', 'manual'] as const;
export type OrderSource = (typeof ORDER_SOURCES)[number];

/** Delivery sub-status, tracked alongside the main job status */
export const DELIVERY_STATUSES = [
  'pending',
  'dispatched',
  'in_transit',
  'delivered',
  'failed_attempt',
  'rescheduled',
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export const DELIVERY_STATUS_LABELS: Record<DeliveryStatus, string> = {
  pending: 'Pending',
  dispatched: 'Dispatched',
  in_transit: 'In transit',
  delivered: 'Delivered',
  failed_attempt: 'Failed attempt',
  rescheduled: 'Rescheduled',
};

/** Who confirmed the delivery date/time */
export const SCHEDULE_CONFIRMERS = ['customer', 'staff'] as const;
export type ScheduleConfirmer = (typeof SCHEDULE_CONFIRMERS)[number];

export const CUSTOMER_TYPES = ['individual', 'company'] as const;
export type CustomerType = (typeof CUSTOMER_TYPES)[number];

export const PAYMENT_TYPES = ['deposit', 'full'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];

export const PAINT_TYPES = ['glossy', 'matt'] as const;
export type PaintType = (typeof PAINT_TYPES)[number];

export const PAYMENT_STATUSES = ['pending', 'partial', 'paid', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** One checklist per box-preparation step */
export const CHECKLIST_TYPES = ['mechanical', 'hardware', 'software'] as const;
export type ChecklistType = (typeof CHECKLIST_TYPES)[number];

/** Job stage during which each checklist may be edited */
export const CHECKLIST_STAGE: Record<ChecklistType, JobStatus> = {
  mechanical: 'box_mechanical',
  hardware: 'box_hardware',
  software: 'box_software',
};

export const CHECKLIST_LABELS: Record<ChecklistType, string> = {
  mechanical: 'Mechanical',
  hardware: 'Hardware',
  software: 'Software',
};

export const STATUS_REQUEST_DECISIONS = [
  'pending',
  'approved',
  'rejected',
] as const;
export type StatusRequestDecision = (typeof STATUS_REQUEST_DECISIONS)[number];

export const CATALOG_KINDS = ['box_type', 'ral_color'] as const;
export type CatalogKind = (typeof CATALOG_KINDS)[number];

export const TICKET_STATUSES = ['open', 'in_progress', 'resolved', 'closed'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const DEFAULT_CHECKLIST_ITEMS: Record<ChecklistType, string[]> = {
  mechanical: [
    'Box structure assembled & inspected',
    'Lockers fitted',
    'Rubber seals fitted',
    'Vents checked',
    'Hardware holes checked',
    'Paint applied & finish inspected',
    'Mechanical QA passed',
  ],
  hardware: [
    'Electronics set up',
    'Tablet installed',
    'PCB code uploaded & installed',
    'Every wire connection checked with multimeter',
    'Lockers checked',
    'Doors open/close checked',
    'Package detection sensor tested',
    'Barcode scanner tested',
    'Camera tested',
    'Scanner tested',
    'Wi-Fi & antenna checked',
    'Orange rubber attached',
    'Internet tested via LAN',
    'Internet tested via GSM/LTE',
  ],
  software: [
    'App installed on box',
    'Doors open/close through app',
    'Parcel detection verified',
    'OTP generation & verification',
    'PIN creation & unlock',
    'Camera live stream',
    'Notifications tested',
    'Health check passed',
  ],
};
