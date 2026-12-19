import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

const featureList = z.array(z.string().trim().min(1).max(300)).optional().default([]);
const money = z.number().min(0).finite().optional().default(0);

const subscriptionBody = {
  id: z.number().int().positive().optional(),
  name: z.string().min(1).max(120).trim(),
  slug: z.string().trim().max(120).optional(),
  monthlyPrice: money,
  yearlyPrice: money,
  popular: z.boolean().optional().default(false),
  badge: z.string().trim().max(60).optional().default(''),
  priceLabel: z.string().trim().max(120).optional().default(''),
  includesPlan: z.string().trim().max(120).optional().default(''),
  featuresHeading: z.string().trim().max(200).optional().default(''),
  features: featureList,
  status: z.boolean().optional().default(true),
  seo: websiteSeoZod.optional(),
};

export const createSubscriptionSchema = z.object(subscriptionBody);

export const updateSubscriptionSchema = z.object({
  id: z.number().int().positive().optional(),
  name: z.string().min(1).max(120).trim().optional(),
  slug: z.string().trim().max(120).optional(),
  monthlyPrice: z.number().min(0).finite().optional(),
  yearlyPrice: z.number().min(0).finite().optional(),
  popular: z.boolean().optional(),
  badge: z.string().trim().max(60).optional(),
  priceLabel: z.string().trim().max(120).optional(),
  includesPlan: z.string().trim().max(120).optional(),
  featuresHeading: z.string().trim().max(200).optional(),
  features: z.array(z.string().trim().min(1).max(300)).optional(),
  status: z.boolean().optional(),
  seo: websiteSeoZod.optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });
export const slugParamsSchema = z.object({ slug: z.string().min(1).max(120) });
