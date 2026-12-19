import mongoose, { Document, Schema } from 'mongoose';

/** Where on the website the visitor signed up. */
export const NEWSLETTER_SOURCES = ['footer', 'contact', 'notify_me', 'products', 'subscriptions', 'other'] as const;
export type NewsletterSource = (typeof NEWSLETTER_SOURCES)[number];

export interface IWebsiteNewsletter extends Document {
  _id: mongoose.Types.ObjectId;
  email: string;
  /** Every place this email signed up from; one email is stored once. */
  sources: NewsletterSource[];
  /** Products / plans the visitor asked to be notified about (price and launch reveal). */
  productSlugs: string[];
  planSlugs: string[];
  createdAt: Date;
  updatedAt: Date;
}

const WebsiteNewsletterSchema = new Schema<IWebsiteNewsletter>(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    sources: { type: [{ type: String, enum: NEWSLETTER_SOURCES }], default: [] },
    productSlugs: { type: [String], default: [] },
    planSlugs: { type: [String], default: [] },
  },
  { timestamps: true }
);

WebsiteNewsletterSchema.index({ createdAt: -1 });
WebsiteNewsletterSchema.index({ sources: 1 });

export const WebsiteNewsletter = mongoose.model<IWebsiteNewsletter>(
  'WebsiteNewsletter',
  WebsiteNewsletterSchema
);
