import mongoose, { Document, Schema } from 'mongoose';
import type { CatalogKind } from '@dropv-ops/shared';

export interface ICatalogItem extends Document {
  _id: mongoose.Types.ObjectId;
  kind: CatalogKind;
  code: string;
  name: string;
  hex?: string;
  meta?: Record<string, unknown>;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const CatalogItemSchema = new Schema<ICatalogItem>(
  {
    kind: { type: String, enum: ['box_type', 'ral_color'], required: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    hex: { type: String },
    meta: { type: Schema.Types.Mixed, default: {} },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

CatalogItemSchema.index({ kind: 1, code: 1 }, { unique: true });

export const CatalogItem = mongoose.model<ICatalogItem>('CatalogItem', CatalogItemSchema);
