import { z } from 'zod';
import { NEWSLETTER_SOURCES } from './website.newsletter.model';

const slug = z.string().trim().min(1).max(120);

export const subscribeNewsletterSchema = z.object({
  email: z.string().trim().email().max(200),
  source: z.enum(NEWSLETTER_SOURCES).optional().default('footer'),
  productSlug: slug.optional(),
  planSlug: slug.optional(),
});

/** "Notify me" waitlist: one email when pricing and launch go live. */
export const notifyMeSchema = z.object({
  email: z.string().trim().email().max(200),
  productSlug: slug.optional(),
  planSlug: slug.optional(),
});

export const listNewsletterQuerySchema = z.object({
  source: z.enum(NEWSLETTER_SOURCES).optional(),
});
