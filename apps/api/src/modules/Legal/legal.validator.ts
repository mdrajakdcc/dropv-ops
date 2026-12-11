import { z } from 'zod';
import { LEGAL_PAGES } from './legal.constants';
import { websiteSeoZod } from '../Website/website.seo';

const slugs = LEGAL_PAGES.map((page) => page.slug) as [string, ...string[]];

export const legalSlugParamsSchema = z.object({
  slug: z.enum(slugs),
});

export const updateLegalPageSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  content: z.string().max(100000).optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});
