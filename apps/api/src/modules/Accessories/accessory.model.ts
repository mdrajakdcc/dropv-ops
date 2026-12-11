import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IAccessory extends Omit<Document, 'id'> {
  _id: mongoose.Types.ObjectId;
  id: number;
  name: string;
  slug: string;
  description: string;
  price: number;
  stripePriceId: string;
  discountPrice: number;
  discountPriceId: string;
  status: boolean;
  stock: number;
  image: string;
  bannerImage: string;
  carouselImages: string[];
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const AccessorySchema = new Schema<IAccessory>(
  {
    id: { type: Number, required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    price: { type: Number, default: 0, min: 0 },
    stripePriceId: { type: String, default: '', trim: true },
    discountPrice: { type: Number, default: 0, min: 0 },
    discountPriceId: { type: String, default: '', trim: true },
    status: { type: Boolean, default: true },
    stock: { type: Number, default: 0, min: 0 },
    image: { type: String, default: '', trim: true },
    bannerImage: { type: String, default: '', trim: true },
    carouselImages: { type: [String], default: [] },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true, id: false }
);

AccessorySchema.index({ id: 1 }, { unique: true });
AccessorySchema.index({ slug: 1 }, { unique: true });
AccessorySchema.index({ status: 1, name: 1 });

export const Accessory = mongoose.model<IAccessory>('Accessory', AccessorySchema);
