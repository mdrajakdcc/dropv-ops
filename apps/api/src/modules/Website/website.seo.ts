import { Schema } from 'mongoose';
import { z } from 'zod';

export type WebsiteSeo = {
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogUrl: string;
  ogType: string;
};

export const EMPTY_WEBSITE_SEO: WebsiteSeo = {
  metaTitle: '',
  metaDescription: '',
  keywords: '',
  ogTitle: '',
  ogDescription: '',
  ogImage: '',
  ogUrl: '',
  ogType: 'website',
};

export const websiteSeoMongooseSchema = new Schema(
  {
    metaTitle: { type: String, default: '', trim: true },
    metaDescription: { type: String, default: '', trim: true },
    keywords: { type: String, default: '', trim: true },
    ogTitle: { type: String, default: '', trim: true },
    ogDescription: { type: String, default: '', trim: true },
    ogImage: { type: String, default: '', trim: true },
    ogUrl: { type: String, default: '', trim: true },
    ogType: { type: String, default: 'website', trim: true },
  },
  { _id: false }
);

const seoText = (max: number) => z.string().trim().max(max).optional().default('');

export const websiteSeoZod = z.object({
  metaTitle: seoText(160),
  metaDescription: seoText(320),
  keywords: seoText(1000),
  ogTitle: seoText(160),
  ogDescription: seoText(320),
  ogImage: seoText(2000),
  ogUrl: seoText(2000),
  ogType: seoText(40),
});

export function toWebsiteSeo(seo?: Partial<WebsiteSeo> | null): WebsiteSeo {
  return {
    metaTitle: seo?.metaTitle || '',
    metaDescription: seo?.metaDescription || '',
    keywords: seo?.keywords || '',
    ogTitle: seo?.ogTitle || '',
    ogDescription: seo?.ogDescription || '',
    ogImage: seo?.ogImage || '',
    ogUrl: seo?.ogUrl || '',
    ogType: seo?.ogType || 'website',
  };
}

export function applySeo(item: { seo?: WebsiteSeo }, seo: unknown) {
  if (!seo || typeof seo !== 'object') return;
  item.seo = toWebsiteSeo({ ...toWebsiteSeo(item.seo), ...(seo as Partial<WebsiteSeo>) });
}
