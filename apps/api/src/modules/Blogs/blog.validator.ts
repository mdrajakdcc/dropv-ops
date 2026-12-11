import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

const pathSchema = z.string().trim().max(2000).optional().default('');

const blogBody = {
  id: z.number().int().positive().optional(),
  title: z.string().min(1).max(200).trim(),
  slug: z.string().trim().max(200).optional(),
  excerpt: z.string().max(2000).optional().default(''),
  content: z.string().max(200000).optional().default(''),
  image: pathSchema,
  publishedAt: z.union([z.string(), z.null()]).optional(),
  status: z.boolean().optional().default(true),
  seo: websiteSeoZod.optional(),
};

export const createBlogSchema = z.object(blogBody);

export const updateBlogSchema = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().min(1).max(200).trim().optional(),
  slug: z.string().trim().max(200).optional(),
  excerpt: z.string().max(2000).optional(),
  content: z.string().max(200000).optional(),
  image: z.string().trim().max(2000).optional(),
  publishedAt: z.union([z.string(), z.null()]).optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const slugParamsSchema = z.object({ slug: z.string().min(1).max(200) });
