import mongoose, { Document, Schema } from 'mongoose';
import { websiteSeoMongooseSchema, type WebsiteSeo } from '../Website/website.seo';

export interface IEvent extends Omit<Document, 'id'> {
  _id: mongoose.Types.ObjectId;
  id: number;
  title: string;
  slug: string;
  dateLabel: string;
  description: string;
  image: string;
  videoUrl: string;
  sort: number;
  status: boolean;
  seo: WebsiteSeo;
  createdAt: Date;
  updatedAt: Date;
}

const EventSchema = new Schema<IEvent>(
  {
    id: { type: Number, required: true },
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true },
    dateLabel: { type: String, default: '', trim: true },
    description: { type: String, default: '', trim: true },
    image: { type: String, default: '', trim: true },
    videoUrl: { type: String, default: '', trim: true },
    sort: { type: Number, default: 0 },
    status: { type: Boolean, default: true },
    seo: { type: websiteSeoMongooseSchema, default: () => ({}) },
  },
  { timestamps: true, id: false }
);

EventSchema.index({ id: 1 }, { unique: true });
EventSchema.index({ slug: 1 }, { unique: true });
EventSchema.index({ status: 1, sort: 1, id: 1 });

export const Event = mongoose.model<IEvent>('Event', EventSchema);
