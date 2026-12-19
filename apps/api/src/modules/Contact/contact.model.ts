import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IContactSocialLink {
  platform: string;
  url: string;
}

export interface IContactBusinessHour {
  label: string;
  hours: string;
}

export interface IContactInfo extends Document {
  _id: mongoose.Types.ObjectId;
  key: string;
  address: string;
  phone: string;
  email: string;
  whatsapp: string;
  website: string;
  mapUrl: string;
  /** Page heading and intro, e.g. "Get In Touch With Us". */
  title: string;
  intro: string;
  formTitle: string;
  newsletterTitle: string;
  newsletterBody: string;
  socialLinks: IContactSocialLink[];
  businessHours: IContactBusinessHour[];
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const SocialLinkSchema = new Schema<IContactSocialLink>(
  {
    platform: { type: String, default: '', trim: true },
    url: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const BusinessHourSchema = new Schema<IContactBusinessHour>(
  {
    label: { type: String, default: '', trim: true },
    hours: { type: String, default: '', trim: true },
  },
  { _id: false }
);

const ContactInfoSchema = new Schema<IContactInfo>(
  {
    key: { type: String, required: true, trim: true, default: 'website' },
    address: { type: String, default: '', trim: true },
    phone: { type: String, default: '', trim: true },
    email: { type: String, default: '', trim: true },
    whatsapp: { type: String, default: '', trim: true },
    website: { type: String, default: '', trim: true },
    mapUrl: { type: String, default: '', trim: true },
    title: { type: String, default: '', trim: true },
    intro: { type: String, default: '', trim: true },
    formTitle: { type: String, default: '', trim: true },
    newsletterTitle: { type: String, default: '', trim: true },
    newsletterBody: { type: String, default: '', trim: true },
    socialLinks: { type: [SocialLinkSchema], default: [] },
    businessHours: { type: [BusinessHourSchema], default: [] },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

ContactInfoSchema.index({ key: 1 }, { unique: true });

export const ContactInfo = mongoose.model<IContactInfo>('ContactInfo', ContactInfoSchema);
