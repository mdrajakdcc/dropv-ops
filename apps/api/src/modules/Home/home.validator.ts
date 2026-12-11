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

const reelSchema = z.object({
  url: z.string().trim().max(2000).optional().default(''),
  image: pathSchema,
});

const highlightSchema = z.object({
  title: z.string().trim().max(200).optional().default(''),
  body: longText,
  bullets: stringList,
  image: pathSchema,
});

export const updateHomeSchema = z.object({
  status: z.boolean().optional(),
  brochureUrl: pathSchema.optional(),
  footerTagline: text.optional(),
  hero: z
    .object({
      title: z.string().trim().max(200).optional(),
      subtitle: longText.optional(),
      badges: stringList.optional(),
      ctaLabel: z.string().trim().max(80).optional(),
      ctaUrl: pathSchema.optional(),
      image: pathSchema.optional(),
      videoUrl: pathSchema.optional(),
    })
    .optional(),
  whatIs: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      image: pathSchema.optional(),
      videoUrl: pathSchema.optional(),
    })
    .optional(),
  howItWorks: z
    .object({
      title: z.string().trim().max(200).optional(),
      items: z.array(cardSchema).optional(),
    })
    .optional(),
  reels: z
    .object({
      title: z.string().trim().max(200).optional(),
      items: z.array(reelSchema).optional(),
    })
    .optional(),
  comparison: z
    .object({
      title: z.string().trim().max(200).optional(),
      beforeTitle: z.string().trim().max(200).optional(),
      afterTitle: z.string().trim().max(200).optional(),
      beforeItems: stringList.optional(),
      afterItems: stringList.optional(),
      beforeImage: pathSchema.optional(),
      afterImage: pathSchema.optional(),
    })
    .optional(),
  highlights: z.array(highlightSchema).optional(),
  app: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
      items: z.array(cardSchema).optional(),
    })
    .optional(),
  eventsIntro: z
    .object({
      title: z.string().trim().max(200).optional(),
      body: longText.optional(),
    })
    .optional(),
  seo: websiteSeoZod.optional(),
});
