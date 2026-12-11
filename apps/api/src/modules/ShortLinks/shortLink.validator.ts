import { z } from 'zod';
import mongoose from 'mongoose';
import { RESERVED_SLUGS, SLUG_PATTERN } from './shortLink.constants';

function isHttpUrl(value: string) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const optionalSlug = z
  .string()
  .trim()
  .optional()
  .transform((v) => {
    if (v == null || v === '') return undefined;
    return v.toLowerCase();
  })
  .refine((v) => v == null || SLUG_PATTERN.test(v), {
    message: 'Slug must be 2–48 characters: letters, numbers, and hyphens',
  })
  .refine((v) => v == null || !RESERVED_SLUGS.has(v), {
    message: 'That short code is reserved',
  });

const optionalExpiry = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v == null || v === '') return null;
    const raw = String(v).trim();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(raw)
      ? new Date(`${raw}T23:59:59.999Z`)
      : new Date(raw);
    return date;
  })
  .refine((v) => v == null || !Number.isNaN(v.getTime()), {
    message: 'Expiry must be a valid date',
  })
  .refine((v) => v == null || v.getTime() > Date.now(), {
    message: 'Expiry must be in the future',
  });

export const createShortLinkSchema = z.object({
  title: z.string().trim().min(1).max(200),
  destinationUrl: z
    .string()
    .trim()
    .min(1)
    .max(2048)
    .refine(isHttpUrl, { message: 'Destination must be an http or https URL' }),
  slug: optionalSlug,
  expiresAt: optionalExpiry,
});

export const idParamsSchema = z.object({
  id: z.string().refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid id' }),
});

export const uploadFileSchema = z.object({
  title: z.string().trim().min(1).max(200),
});
