import mongoose, { Document, Schema } from 'mongoose';
import type { PaymentType } from '@dropv-ops/shared';
import { PRODUCT_INSTALLATION_TYPES, type ProductInstallationType } from '../Products/product.model';

export interface IWebsitePendingCheckout extends Document {
  _id: mongoose.Types.ObjectId;
  sessionId: string;
  amount: number;
  shipmentFee?: number;
  currency: string;
  paymentType: PaymentType;
  name?: string;
  customerEmail?: string;
  customer?: Record<string, unknown>;
  items?: unknown[];
  products?: unknown[];
  notes?: string;
  promoCode?: string;
  installationType?: ProductInstallationType;
  civilWork?: 'own' | 'company_team';
  civilWorkPrice?: number;
  configuration?: Record<string, unknown>;
  cartSessionId?: string;
  provider: 'stripe';
  failureReason?: string;
  jobId?: mongoose.Types.ObjectId | null;
  jobIds?: mongoose.Types.ObjectId[];
  status: 'pending' | 'completed' | 'failed';
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const WebsitePendingCheckoutSchema = new Schema<IWebsitePendingCheckout>(
  {
    sessionId: { type: String, required: true, trim: true },
    amount: { type: Number, required: true },
    shipmentFee: { type: Number, min: 0 },
    currency: { type: String, default: 'usd', trim: true },
    paymentType: { type: String, enum: ['deposit', 'full'], default: 'full' },
    name: { type: String, trim: true },
    customerEmail: { type: String, trim: true, lowercase: true },
    customer: { type: Schema.Types.Mixed },
    items: { type: Schema.Types.Mixed },
    products: { type: Schema.Types.Mixed },
    notes: { type: String, trim: true },
    promoCode: { type: String, trim: true, uppercase: true },
    installationType: { type: String, enum: PRODUCT_INSTALLATION_TYPES },
    civilWork: { type: String, enum: ['own', 'company_team'] },
    civilWorkPrice: { type: Number, min: 0 },
    configuration: { type: Schema.Types.Mixed },
    cartSessionId: { type: String, trim: true },
    provider: { type: String, enum: ['stripe'], default: 'stripe' },
    failureReason: { type: String, trim: true },
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    jobIds: [{ type: Schema.Types.ObjectId, ref: 'Job' }],
    status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

WebsitePendingCheckoutSchema.index({ sessionId: 1 }, { unique: true });
WebsitePendingCheckoutSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WebsitePendingCheckout = mongoose.model<IWebsitePendingCheckout>(
  'WebsitePendingCheckout',
  WebsitePendingCheckoutSchema
);
