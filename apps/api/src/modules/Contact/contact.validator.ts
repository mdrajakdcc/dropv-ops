import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

export const updateContactSchema = z.object({
  address: z.string().trim().max(2000).optional(),
  phone: z.string().trim().max(80).optional(),
  email: z.string().trim().max(200).optional(),
  whatsapp: z.string().trim().max(80).optional(),
  website: z.string().trim().max(200).optional(),
  mapUrl: z.string().trim().max(2000).optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});

export const createContactFormSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().min(1).max(80),
  message: z.string().trim().min(1).max(5000),
});
