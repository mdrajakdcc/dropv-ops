import { z } from 'zod';
import { websiteSeoZod } from '../Website/website.seo';

const pathSchema = z.string().trim().max(2000).optional().default('');
const text = z.string().trim().max(4000).optional().default('');
const longText = z.string().trim().max(20000).optional().default('');
const stringList = z.array(z.string().trim().max(400)).optional();

const cardSchema = z.object({
  title: z.string().trim().max(200).optional().default(''),
  description: z.string().trim().max(2000).optional().default(''),
  image: pathSchema,
});


const statSchema = z.object({
  label: z.string().trim().max(120).optional().default(''),
  value: z.string().trim().max(120).optional().default(''),
});

const lookbookSchema = z.object({
  title: z.string().trim().max(200).optional().default(''),
  image: pathSchema,
  productSlug: z.string().trim().max(120).optional().default(''),
});

const fitSchema = z.object({
  productSlug: z.string().trim().max(120).optional().default(''),
  label: z.string().trim().max(120).optional().default(''),
  value: z.string().trim().max(120).optional().default(''),
});

const faqItemSchema = z.object({
  question: z.string().trim().max(400).optional().default(''),
  answer: z.string().trim().max(4000).optional().default(''),
});

const slugList = z.array(z.string().trim().min(1).max(120)).max(20);

export const updateHomeSchema = z.object({
  status: z.boolean().optional(),
  footerTagline: text.optional(),
  hero: z
    .object({
      title: z.string().trim().max(200).optional(),
      subtitle: longText.optional(),
      badges: stringList.optional(),
      ctaLabel: z.string().trim().max(80).optional(),
      ctaUrl: pathSchema.optional(),
      secondaryCtaLabel: z.string().trim().max(80).optional(),
      secondaryCtaUrl: pathSchema.optional(),
      image: pathSchema.optional(),
      videoUrl: pathSchema.optional(),
    })
    .optional(),
  stats: z.array(statSchema).max(20).optional(),
  compare: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      productSlugs: slugList.optional(),
      specKeys: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
    })
    .optional(),
  lookbook: z
    .object({
      title: z.string().trim().max(200).optional(),
      items: z.array(lookbookSchema).max(50).optional(),
    })
    .optional(),
  fitGuide: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      items: z.array(fitSchema).max(50).optional(),
    })
    .optional(),
  howItWorks: z
    .object({
      title: z.string().trim().max(200).optional(),
      items: z.array(cardSchema).optional(),
    })
    .optional(),
  faq: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      ctaLabel: z.string().trim().max(80).optional(),
      ctaUrl: pathSchema.optional(),
      items: z.array(faqItemSchema).max(100).optional(),
    })
    .optional(),
  app: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      image: pathSchema.optional(),
      badges: stringList.optional(),
      items: z.array(cardSchema).optional(),
    })
    .optional(),
  seo: websiteSeoZod.optional(),
});
