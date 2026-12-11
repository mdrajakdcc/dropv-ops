import { z } from 'zod';
import { isValidUsMobile, US_MOBILE_HINT } from '@dropv-ops/shared';

const managerIdField = z.string().nullable().optional();

/** Empty / omitted → undefined; otherwise must be a UAE mobile */
const optionalUaeMobile = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v == null || v === '' ? undefined : v))
  .refine((v) => v == null || isValidUsMobile(v), { message: US_MOBILE_HINT });

const optionalNullableUaeMobile = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v == null) return v; // keep null to clear
    const trimmed = String(v).trim();
    return trimmed === '' ? null : trimmed;
  })
  .refine((v) => v == null || isValidUsMobile(v), { message: US_MOBILE_HINT });

export const createUserSchema = z.object({
  name: z.string().min(2).max(100),
  email: z.string().email(),
  phone: optionalUaeMobile,
  password: z.string().min(8),
  roleIds: z.array(z.string()).min(1),
  managerId: managerIdField,
  isActive: z.boolean().optional(),
});

export const updateUserSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.string().email().optional(),
  phone: optionalNullableUaeMobile,
  password: z.string().min(8).optional(),
  roleIds: z.array(z.string()).min(1).optional(),
  managerId: managerIdField,
  isActive: z.boolean().optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
