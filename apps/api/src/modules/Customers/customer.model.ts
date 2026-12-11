import mongoose, { Document, Schema } from 'mongoose';
import type { CustomerType } from '@dropv-ops/shared';

export interface ICustomer extends Document {
  _id: mongoose.Types.ObjectId;
  type: CustomerType;
  name: string;
  email?: string;
  phone: string;
  companyName?: string;
  /** Street address (line 1) */
  addressLine?: string;
  /** Apt / suite / unit */
  addressLine2?: string;
  city?: string;
  /** 2-letter US state code */
  state?: string;
  zip?: string;
  country?: string;
  /** IANA timezone for customer-facing times (derived from state) */
  timezone?: string;
  mapsPin?: { lat: number; lng: number; url?: string };
  deviceBackendUserId?: string;
  inventoryCustomerId?: string;
  anonymizedAt?: Date | null;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const CustomerSchema = new Schema<ICustomer>(
  {
    type: { type: String, enum: ['individual', 'company'], default: 'individual' },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true },
    phone: { type: String, required: true, trim: true },
    companyName: { type: String, trim: true },
    addressLine: { type: String, trim: true },
    addressLine2: { type: String, trim: true },
    city: { type: String, trim: true },
    state: { type: String, trim: true, uppercase: true },
    zip: { type: String, trim: true },
    country: { type: String, trim: true, default: 'US' },
    timezone: { type: String, trim: true },
    mapsPin: {
      lat: Number,
      lng: Number,
      url: String,
    },
    deviceBackendUserId: { type: String },
    inventoryCustomerId: { type: String },
    anonymizedAt: { type: Date, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

CustomerSchema.index({ email: 1 });
CustomerSchema.index({ phone: 1 });
CustomerSchema.index({ state: 1, city: 1 });

export const Customer = mongoose.model<ICustomer>('Customer', CustomerSchema);
