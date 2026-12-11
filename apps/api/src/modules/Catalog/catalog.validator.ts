import { z } from 'zod';
import { CATALOG_KINDS } from '@dropv-ops/shared';

const hexSchema = z
  .string()
  .regex(/^#?[0-9A-Fa-f]{6}$/, 'Hex must be 6 digits, e.g. #A5A5A5')
  .transform((v) => (v.startsWith('#') ? v.toUpperCase() : `#${v.toUpperCase()}`));

export const createCatalogSchema = z
  .object({
    kind: z.enum(CATALOG_KINDS),
    code: z.string().min(1).max(50),
    name: z.string().min(1).max(100),
    hex: z.string().optional(),
    meta: z.record(z.unknown()).optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'ral_color') {
      if (!data.hex) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Hex colour is required for RAL colours',
          path: ['hex'],
        });
        return;
      }
      const parsed = hexSchema.safeParse(data.hex);
      if (!parsed.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Hex must be 6 digits, e.g. #A5A5A5',
          path: ['hex'],
        });
      }
    }
    if (data.kind === 'box_type' && data.meta && 'price' in data.meta) {
      const price = data.meta.price;
      if (price != null && (typeof price !== 'number' || !Number.isFinite(price) || price < 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Price must be a non-negative number',
          path: ['meta', 'price'],
        });
      }
    }
  })
  .transform((data) => {
    if (data.kind === 'ral_color' && data.hex) {
      const parsed = hexSchema.safeParse(data.hex);
      if (parsed.success) return { ...data, hex: parsed.data };
    }
    let code = data.code.trim().toUpperCase().replace(/\s+/g, '');
    if (data.kind === 'ral_color' && /^\d+$/.test(code)) code = `RAL${code}`;
    return { ...data, code };
  });

export const updateCatalogSchema = z
  .object({
    kind: z.enum(CATALOG_KINDS).optional(),
    code: z.string().min(1).max(50).optional(),
    name: z.string().min(1).max(100).optional(),
    hex: z.string().optional().nullable(),
    meta: z.record(z.unknown()).optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.hex != null && data.hex !== '') {
      const parsed = hexSchema.safeParse(data.hex);
      if (!parsed.success) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Hex must be 6 digits, e.g. #A5A5A5',
          path: ['hex'],
        });
      }
    }
    if (data.meta && 'price' in data.meta) {
      const price = data.meta.price;
      if (price != null && (typeof price !== 'number' || !Number.isFinite(price) || price < 0)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Price must be a non-negative number',
          path: ['meta', 'price'],
        });
      }
    }
  })
  .transform((data) => {
    const next = { ...data };
    if (typeof next.code === 'string') {
      next.code = next.code.trim().toUpperCase().replace(/\s+/g, '');
    }
    if (typeof next.hex === 'string' && next.hex) {
      const parsed = hexSchema.safeParse(next.hex);
      if (parsed.success) next.hex = parsed.data;
    }
    return next;
  });

export const idParamsSchema = z.object({ id: z.string().min(1) });
