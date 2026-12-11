import mongoose, { Document, Schema } from 'mongoose';

export interface IWebsiteNewsletter extends Document {
  _id: mongoose.Types.ObjectId;
  email: string;
  createdAt: Date;
}

const WebsiteNewsletterSchema = new Schema<IWebsiteNewsletter>(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

WebsiteNewsletterSchema.index({ createdAt: -1 });

export const WebsiteNewsletter = mongoose.model<IWebsiteNewsletter>(
  'WebsiteNewsletter',
  WebsiteNewsletterSchema
);
