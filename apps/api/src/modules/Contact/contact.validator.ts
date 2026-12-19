import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

export const updateContactSchema = z.object({
  address: z.string().trim().max(2000).optional(),
  phone: z.string().trim().max(80).optional(),
  email: z.string().trim().max(200).optional(),
  whatsapp: z.string().trim().max(80).optional(),
  website: z.string().trim().max(200).optional(),
  mapUrl: z.string().trim().max(2000).optional(),
  title: z.string().trim().max(200).optional(),
  intro: z.string().trim().max(2000).optional(),
  formTitle: z.string().trim().max(200).optional(),
  newsletterTitle: z.string().trim().max(200).optional(),
  newsletterBody: z.string().trim().max(1000).optional(),
  socialLinks: z
    .array(
      z.object({
        platform: z.string().trim().min(1).max(60),
        url: z.string().trim().url().max(2000),
      })
    )
    .max(20)
    .optional(),
  businessHours: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(80),
        hours: z.string().trim().max(120).optional().default(''),
      })
    )
    .max(14)
    .optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});

export const createContactFormSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  // dropv.com's contact form sends only name, email and message.
  phone: z.string().trim().max(80).optional().default(''),
  subject: z.string().trim().max(200).optional().default(''),
  /** Product the visitor asked about, when the form is opened from a product page. */
  productSlug: z.string().trim().max(120).optional().default(''),
  message: z.string().trim().min(1).max(5000),
});
