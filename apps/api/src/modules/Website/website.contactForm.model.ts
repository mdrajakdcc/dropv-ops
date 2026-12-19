import mongoose, { Document, Schema } from 'mongoose';

export interface IWebsiteContactForm extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  phone: string;
  subject: string;
  productSlug: string;
  message: string;
  leadId?: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

const WebsiteContactFormSchema = new Schema<IWebsiteContactForm>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, default: '', trim: true },
    subject: { type: String, default: '', trim: true },
    productSlug: { type: String, default: '', trim: true },
    message: { type: String, required: true, trim: true },
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

WebsiteContactFormSchema.index({ createdAt: -1 });

export const WebsiteContactForm = mongoose.model<IWebsiteContactForm>(
  'WebsiteContactForm',
  WebsiteContactFormSchema
);
