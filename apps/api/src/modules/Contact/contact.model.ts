import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IContactInfo extends Document {
  _id: mongoose.Types.ObjectId;
  key: string;
  address: string;
  phone: string;
  email: string;
  whatsapp: string;
  website: string;
  mapUrl: string;
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const ContactInfoSchema = new Schema<IContactInfo>(
  {
    key: { type: String, required: true, trim: true, default: 'website' },
    address: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    whatsapp: { type: String, default: '', trim: true },
    website: { type: String, default: '', trim: true },
    mapUrl: { type: String, default: '', trim: true },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

ContactInfoSchema.index({ key: 1 }, { unique: true });

export const ContactInfo = mongoose.model<IContactInfo>('ContactInfo', ContactInfoSchema);
