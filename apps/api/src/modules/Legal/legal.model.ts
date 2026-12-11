import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface ILegalPage extends Document {
  _id: mongoose.Types.ObjectId;
  slug: string;
  title: string;
  content: string;
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const LegalPageSchema = new Schema<ILegalPage>(
  {
    slug: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, default: '' },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true }
);

LegalPageSchema.index({ slug: 1 }, { unique: true });
LegalPageSchema.index({ status: 1, title: 1 });

export const LegalPage = mongoose.model<ILegalPage>('LegalPage', LegalPageSchema);
