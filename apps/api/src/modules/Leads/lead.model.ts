import mongoose, { Document, Schema } from 'mongoose';
import { LEAD_SOURCES, type LeadSource, type LeadStage } from '@dropv-ops/shared';

export interface ILead extends Document {
  _id: mongoose.Types.ObjectId;
  stage: LeadStage;
  source: LeadSource;
  ownerId: mongoose.Types.ObjectId;
  customerId?: mongoose.Types.ObjectId | null;
  jobId?: mongoose.Types.ObjectId | null;
  // draft contact / deal fields before customer record
  name: string;
  email?: string;
  phone?: string;
  notes?: string;
  addressLine2?: string;
  state?: string;
  zip?: string;
  city?: string;
  addressLine?: string;
  mapsPin?: { lat: number; lng: number; url?: string };
  boxTypeCode?: string;
  boxColorRal?: string;
  doorColorRal?: string;
  paintType?: string;
  amount?: number;
  paymentType?: 'deposit' | 'full';
  depositAmount?: number;
  /** Ops product (Products section) slug */
  productSlug?: string;
  inventoryStockKey?: string;
  inventoryProductTypeId?: string;
  inventoryColorName?: string;
  inventoryColorCode?: string;
  lostReason?: string;
  followUpAt?: Date | null;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const LeadSchema = new Schema<ILead>(
  {
    stage: {
      type: String,
      enum: ['new', 'contacted', 'follow_up', 'confirmed', 'lost'],
      default: 'new',
    },
    source: { type: String, enum: [...LEAD_SOURCES], default: 'website' },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    notes: { type: String },
    addressLine2: { type: String, trim: true },
    state: { type: String, trim: true, uppercase: true },
    zip: { type: String, trim: true },
    city: { type: String, trim: true },
    addressLine: { type: String, trim: true },
    mapsPin: {
      lat: Number,
      lng: Number,
      url: String,
    },
    boxTypeCode: { type: String },
    boxColorRal: { type: String },
    doorColorRal: { type: String },
    paintType: { type: String, trim: true },
    amount: { type: Number },
    paymentType: { type: String, enum: ['deposit', 'full'] },
    depositAmount: { type: Number },
    productSlug: { type: String, trim: true },
    inventoryStockKey: { type: String },
    inventoryProductTypeId: { type: String },
    inventoryColorName: { type: String },
    inventoryColorCode: { type: String },
    lostReason: { type: String },
    followUpAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

LeadSchema.index({ ownerId: 1, stage: 1 });
LeadSchema.index({ stage: 1, createdAt: -1 });
LeadSchema.index({ followUpAt: 1 });

export const Lead = mongoose.model<ILead>('Lead', LeadSchema);
