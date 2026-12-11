import { z } from 'zod';
import {
  LEAD_SOURCES,
  LEAD_STAGES,
  PAINT_TYPES,
  PAYMENT_TYPES,
  US_STATE_CODES,
  isValidUsPhone,
  normalizeUsPhone,
} from '@dropv-ops/shared';

const leadMapsPinSchema = z
  .object({
    lat: z.number(),
    lng: z.number(),
    url: z.string().optional(),
  })
  .optional()
  .transform((pin) => {
    if (!pin) return pin;
    const url = typeof pin.url === 'string' ? pin.url.trim() : '';
    // Do not invent a default center URL — only persist an explicit pin link
    return { lat: pin.lat, lng: pin.lng, url: url || undefined };
  });

const optionalEmail = z.preprocess(
  (v) => (v === '' || v == null ? undefined : v),
  z.string().email('Enter a valid email').optional()
);

function refineDepositVsTotal(
  data: { paymentType?: string; amount?: number; depositAmount?: number | null },
  ctx: z.RefinementCtx
) {
  if (data.paymentType !== 'deposit') return;
  const deposit = data.depositAmount;
  if (deposit == null || !(Number(deposit) > 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Enter a deposit amount',
      path: ['depositAmount'],
    });
  }
  if (data.amount != null && deposit != null && Number(deposit) >= Number(data.amount)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Deposit must be less than the total amount',
      path: ['depositAmount'],
    });
  }
}

const usPhoneRequired = z
  .string({ required_error: 'Phone number is required' })
  .min(1, 'Phone number is required')
  .refine((v) => isValidUsPhone(v), { message: 'Enter a valid US phone number, e.g. (555) 123-4567' })
  .transform((v) => normalizeUsPhone(v)!);

const usPhoneOptionalOnUpdate = z.preprocess(
  (v) => (v === '' || v == null ? undefined : v),
  z
    .string()
    .refine((v) => isValidUsPhone(v), { message: 'Enter a valid US phone number, e.g. (555) 123-4567' })
    .transform((v) => normalizeUsPhone(v)!)
    .optional()
);

const leadBodyFields = z.object({
  source: z.enum(LEAD_SOURCES).default('website'),
  name: z.string().min(1),
  email: optionalEmail,
  phone: usPhoneRequired,
  notes: z.string().optional(),
  ownerId: z.string().optional(),
  addressLine2: z.string().optional(),
  // Optional on a lead, but when given it must be a real US state / ZIP
  state: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : undefined),
    z.enum(US_STATE_CODES as [string, ...string[]], { errorMap: () => ({ message: 'Select a US state' }) }).optional()
  ),
  zip: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() ? v.trim() : undefined),
    z.string().regex(/^\d{5}(-\d{4})?$/, 'Enter a 5-digit ZIP').optional()
  ),
  city: z.string().optional(),
  addressLine: z.string().optional(),
  mapsPin: leadMapsPinSchema,
  productSlug: z.string().trim().optional(),
  boxTypeCode: z.string().optional(),
  boxColorRal: z.string().optional(),
  doorColorRal: z.string().optional(),
  paintType: z.enum(PAINT_TYPES).optional(),
  amount: z.number().optional(),
  paymentType: z.enum(PAYMENT_TYPES).optional(),
  depositAmount: z.number().nonnegative().optional().nullable(),
  inventoryStockKey: z.string().optional(),
  inventoryProductTypeId: z.string().optional(),
  inventoryColorName: z.string().optional(),
  inventoryColorCode: z.string().optional(),
});

export const createLeadSchema = leadBodyFields.superRefine(refineDepositVsTotal);

export const updateLeadSchema = leadBodyFields
  .partial()
  .extend({
    stage: z.enum(LEAD_STAGES).optional(),
    lostReason: z.string().optional(),
    followUpAt: z.string().datetime().optional().nullable(),
    phone: usPhoneOptionalOnUpdate,
    email: optionalEmail,
  })
  .superRefine(refineDepositVsTotal);

export const winLeadSchema = z.object({
  customer: z.object({
    type: z.enum(['individual', 'company']).default('individual'),
    name: z.string().min(1),
    email: optionalEmail,
    phone: usPhoneRequired,
    companyName: z.string().optional(),
    addressLine: z.string().trim().min(1, 'Street address is required'),
    addressLine2: z.string().optional(),
    city: z.string().trim().min(1, 'City is required'),
    state: z.enum(US_STATE_CODES as [string, ...string[]], {
      errorMap: () => ({ message: 'Select a US state' }),
    }),
    zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a 5-digit ZIP'),
    mapsPin: z
      .object({
        lat: z.number(),
        lng: z.number(),
        url: z.string().optional(),
      })
      .optional()
      .transform((pin) => {
        if (!pin) return pin;
        const url = typeof pin.url === 'string' ? pin.url.trim() : '';
        if (!url) return undefined;
        return { lat: pin.lat, lng: pin.lng, url };
      }),
  }),
  productSlug: z.string().trim().min(1, 'Select a product'),
  boxTypeCode: z.string().optional(),
  boxColorRal: z.string().min(1),
  doorColorRal: z.string().min(1),
  paintType: z.enum(PAINT_TYPES).default('matt'),
  amount: z.number().positive(),
  paymentType: z.enum(PAYMENT_TYPES),
  depositAmount: z.number().nonnegative().optional(),
  shipmentFee: z.number().min(0).optional(),
  taxRate: z.number().min(0).max(20).optional(),
  expectedDeliveryAt: z.string().datetime().optional(),
  paymentStatus: z.enum(['pending', 'partial', 'paid', 'refunded']).default('pending'),
  notes: z.string().optional(),
  inventoryStockKey: z.string().optional(),
  inventoryProductTypeId: z.string().optional(),
  inventoryColorName: z.string().optional(),
  inventoryColorCode: z.string().optional().default(''),
}).superRefine(refineDepositVsTotal);

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const assignLeadSchema = z.object({ ownerId: z.string().min(1) });
export const leadPaymentSchema = z.object({
  paymentStatus: z.enum(['pending', 'partial', 'paid', 'refunded']),
});
