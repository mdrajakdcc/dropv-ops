import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IBlog extends Omit<Document, 'id'> {
  _id: mongoose.Types.ObjectId;
  id: number;
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  image: string;
  publishedAt: Date | null;
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const BlogSchema = new Schema<IBlog>(
  {
    id: { type: Number, required: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    excerpt: { type: String, default: '', trim: true },
    content: { type: String, default: '' },
    image: { type: String, default: '', trim: true },
    publishedAt: { type: Date, default: null },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true, id: false }
);

BlogSchema.index({ id: 1 }, { unique: true });
BlogSchema.index({ slug: 1 }, { unique: true });
BlogSchema.index({ status: 1, publishedAt: -1 });

export const Blog = mongoose.model<IBlog>('Blog', BlogSchema);
