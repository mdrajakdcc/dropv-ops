import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface ISubscription extends Omit<Document, 'id'> {
  _id: mongoose.Types.ObjectId;
  id: number;
  name: string;
  slug: string;
  monthlyPrice: number;
  yearlyPrice: number;
  popular: boolean;
  /** Badge text, e.g. "Most Popular". Falls back to "Most Popular" when popular is set. */
  badge: string;
  /** Shown instead of a price while both prices are 0 and the plan is not free, e.g. "Price coming soon". */
  priceLabel: string;
  /** Slug of the plan this one builds on; the website shows "Everything in <that plan>, and". */
  includesPlan: string;
  featuresHeading: string;
  features: string[];
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    id: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    monthlyPrice: { type: Number, default: 0, min: 0 },
    yearlyPrice: { type: Number, default: 0, min: 0 },
    popular: { type: Boolean, default: false },
    badge: { type: String, default: '', trim: true },
    priceLabel: { type: String, default: '', trim: true },
    includesPlan: { type: String, default: '', trim: true },
    featuresHeading: { type: String, default: '', trim: true },
    features: { type: [String], default: [] },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true, id: false }
);

SubscriptionSchema.index({ id: 1 }, { unique: true });
SubscriptionSchema.index({ slug: 1 }, { unique: true });
SubscriptionSchema.index({ status: 1, id: 1 });

export const Subscription = mongoose.model<ISubscription>('Subscription', SubscriptionSchema);
