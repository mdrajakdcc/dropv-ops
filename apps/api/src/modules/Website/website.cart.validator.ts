import { z } from 'zod';

const kind = z.enum(['product', 'accessory']);

export const addCartItemSchema = z.object({
  kind,
  slug: z.string().trim().min(1).max(120),
  qty: z.coerce.number().int().min(1).max(99).optional().default(1),
});

export const removeCartItemSchema = z.object({
  kind,
  slug: z.string().trim().min(1).max(120),
});
