import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

const pathSchema = z.string().trim().max(2000).optional().default('');
const stringList = z.array(z.string().trim().min(1).max(2000)).optional().default([]);
const money = z.number().min(0).finite().optional().default(0);

const accessoryBody = {
  id: z.number().int().positive().optional(),
  name: z.string().min(1).max(120).trim(),
  slug: z.string().trim().max(120).optional(),
  description: z.string().max(8000).optional().default(''),
  price: money,
  stripePriceId: z.string().trim().max(200).optional().default(''),
  discountPrice: money,
  discountPriceId: z.string().trim().max(200).optional().default(''),
  status: z.boolean().optional().default(true),
  stock: z.number().int().min(0).optional().default(0),
  image: pathSchema,
  bannerImage: pathSchema,
  carouselImages: stringList,
  seo: websiteSeoZod.optional(),
};

export const createAccessorySchema = z.object(accessoryBody);

export const updateAccessorySchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().min(1).max(120).trim().optional(),
  slug: z.string().trim().max(120).optional(),
  description: z.string().max(8000).optional(),
  price: z.number().min(0).finite().optional(),
  stripePriceId: z.string().trim().max(200).optional(),
  discountPrice: z.number().min(0).finite().optional(),
  discountPriceId: z.string().trim().max(200).optional(),
  status: z.boolean().optional(),
  stock: z.number().int().min(0).optional(),
  image: z.string().trim().max(2000).optional(),
  bannerImage: z.string().trim().max(2000).optional(),
  carouselImages: z.array(z.string().trim().min(1).max(2000)).optional(),
  seo: websiteSeoZod.optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const slugParamsSchema = z.object({ slug: z.string().min(1).max(120) });
