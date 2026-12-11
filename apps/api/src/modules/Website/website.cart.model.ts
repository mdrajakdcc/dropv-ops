import mongoose, { Document, Schema } from 'mongoose';

export type CartItemKind = 'product' | 'accessory';

export interface IWebsiteCartItem {
  kind: CartItemKind;
  slug: string;
  qty: number;
}

export interface IWebsiteCart extends Document {
  _id: mongoose.Types.ObjectId;
  sessionId: string;
  items: IWebsiteCartItem[];
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const CartItemSchema = new Schema<IWebsiteCartItem>(
  {
    kind: { type: String, required: true, enum: ['product', 'accessory'] },
    slug: { type: String, required: true, trim: true },
    qty: { type: Number, required: true, min: 1, default: 1 },
  },
  { _id: false }
);

const WebsiteCartSchema = new Schema<IWebsiteCart>(
  {
    sessionId: { type: String, required: true, trim: true },
    items: { type: [CartItemSchema], default: [] },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

WebsiteCartSchema.index({ sessionId: 1 }, { unique: true });
WebsiteCartSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WebsiteCart = mongoose.model<IWebsiteCart>('WebsiteCart', WebsiteCartSchema);
