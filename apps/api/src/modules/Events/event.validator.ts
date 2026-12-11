import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

const pathSchema = z.string().trim().max(2000).optional().default('');

const eventBody = {
  id: z.number().int().positive().optional(),
  title: z.string().min(1).max(200).trim(),
  slug: z.string().trim().max(200).optional(),
  dateLabel: z.string().trim().max(120).optional().default(''),
  description: z.string().max(8000).optional().default(''),
  image: pathSchema,
  videoUrl: pathSchema,
  sort: z.number().int().optional().default(0),
  status: z.boolean().optional().default(true),
  seo: websiteSeoZod.optional(),
};

export const createEventSchema = z.object(eventBody);

export const updateEventSchema = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().min(1).max(200).trim().optional(),
  slug: z.string().trim().max(200).optional(),
  dateLabel: z.string().trim().max(120).optional(),
  description: z.string().max(8000).optional(),
  image: z.string().trim().max(2000).optional(),
  videoUrl: z.string().trim().max(2000).optional(),
  sort: z.number().int().optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const slugParamsSchema = z.object({ slug: z.string().min(1).max(200) });
