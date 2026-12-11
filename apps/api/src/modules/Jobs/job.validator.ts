import { z } from 'zod';
import {
  DELIVERY_STATUSES,
  JOB_STATUSES,
  PAINT_TYPES,
  PAYMENT_STATUSES,
  US_STATE_CODES,
} from '@dropv-ops/shared';

export const idParamsSchema = z.object({ id: z.string().min(1) });

const zip = z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a 5-digit ZIP (or ZIP+4)');

export const deliveryAddressSchema = z.object({
  line1: z.string().trim().min(1, 'Street address is required'),
  line2: z.string().trim().optional().default(''),
  city: z.string().trim().min(1, 'City is required'),
  state: z.enum(US_STATE_CODES as [string, ...string[]]),
  zip,
});

export const updateJobSchema = z.object({
  expectedDeliveryAt: z.string().datetime().optional().nullable(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  depositAmount: z.number().min(0).optional(),
  deviceSerial: z.string().trim().optional(),
  inventorySerial: z.string().trim().optional(),
  boxTypeCode: z.string().optional(),
  boxColorRal: z.string().optional(),
  doorColorRal: z.string().optional(),
  paintType: z.enum(PAINT_TYPES).optional(),
  amount: z.number().min(0).optional(),
  shipmentFee: z.number().min(0).optional(),
  /** Sales tax rate in percent (e.g. 8.875) — tax amount/total are recomputed */
  taxRate: z.number().min(0).max(20).optional(),
  deliveryAddress: deliveryAddressSchema.optional(),
  timezone: z.string().trim().optional(),
  carrier: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(120).optional(),
});

/**
 * `engineerId` = assignee for the target stage (mechanical technician, hardware
 * engineer, software engineer or driver). Least-loaded person is used when omitted.
 */
export const advanceStatusSchema = z.object({
  toStatus: z.enum(JOB_STATUSES),
  engineerId: z.string().nullable().optional(),
  note: z.string().optional(),
});

/** QA failure / failed delivery → move job back with a reason */
export const sendBackSchema = z.object({
  toStatus: z.enum(JOB_STATUSES),
  reason: z.string().trim().min(3, 'Please give a reason').max(500),
});

/** @deprecated approvals removed */
export const requestStatusSchema = advanceStatusSchema;
export const decideStatusSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  note: z.string().optional(),
});

export const assignJobSchema = z.object({
  engineerId: z.string().nullable().optional(),
  labourIds: z.array(z.string()).optional(),
});

const slotSchema = z
  .object({ startAt: z.string().datetime(), endAt: z.string().datetime() })
  .refine((s) => new Date(s.endAt) > new Date(s.startAt), { message: 'End must be after start' });

/** Staff proposes delivery windows; the customer picks one via the emailed link */
export const proposeSlotsSchema = z.object({
  slots: z.array(slotSchema).min(1).max(5),
  timezone: z.string().trim().optional(),
});

/** Staff confirms a delivery window on the customer's behalf (e.g. by phone) */
export const confirmScheduleSchema = z
  .object({
    startAt: z.string().datetime(),
    endAt: z.string().datetime(),
    driverId: z.string().nullable().optional(),
    notes: z.string().max(1000).optional(),
  })
  .refine((s) => new Date(s.endAt) > new Date(s.startAt), { message: 'End must be after start' });

export const deliveryUpdateSchema = z.object({
  deliveryStatus: z.enum(DELIVERY_STATUSES),
  note: z.string().max(1000).optional(),
  carrier: z.string().trim().max(80).optional(),
  trackingNumber: z.string().trim().max(120).optional(),
});

export const surveySchema = z.object({
  score: z.number().min(1).max(5),
  externalId: z.string().optional(),
  responses: z.record(z.unknown()).optional(),
});

/** Public signature submission from the customer portal */
export const publicSignatureSchema = z.object({
  signedByName: z.string().trim().min(2).max(120),
  signatureDataUrl: z
    .string()
    .min(1)
    .max(2_000_000)
    .refine((v) => v.startsWith('data:image/'), { message: 'Signature must be an image' }),
  acknowledged: z.literal(true),
});

export const publicPickSlotSchema = z.union([
  z.object({ slotIndex: z.number().int().min(0).max(4) }),
  z.object({ requestChange: z.string().trim().min(3).max(500) }),
]);

/** Manual order entry (phone / showroom / email orders) */
export const createJobSchema = z.object({
  customer: z.object({
    name: z.string().trim().min(2),
    // Optional: when present, customer emails are sent; otherwise they are skipped
    email: z.preprocess(
      (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
      z.string().trim().email('Enter a valid email').optional()
    ),
    phone: z.string().trim().min(10),
    companyName: z.string().trim().optional(),
  }),
  deliveryAddress: deliveryAddressSchema,
  productSlug: z.string().trim().min(1, 'Select a product'),
  boxTypeCode: z.string().trim().optional(),
  boxColorRal: z.string().trim().min(1),
  doorColorRal: z.string().trim().optional(),
  paintType: z.enum(PAINT_TYPES).optional(),
  amount: z.number().min(0),
  shipmentFee: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(20).optional(),
  paymentType: z.enum(['deposit', 'full']).default('full'),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  depositAmount: z.number().min(0).optional(),
  notes: z.string().max(2000).optional(),
});
