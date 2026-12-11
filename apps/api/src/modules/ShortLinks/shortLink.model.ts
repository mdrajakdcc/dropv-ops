import mongoose, { Document, Schema } from 'mongoose';

export type ShortLinkKind = 'url' | 'file';
export type ShortLinkFileStatus = 'pending' | 'ready';

export interface IShortLink extends Document {
  _id: mongoose.Types.ObjectId;
  title: string;
  destinationUrl: string;
  slug: string;
  kind: ShortLinkKind;
  fileStatus?: ShortLinkFileStatus | null;
  originalName?: string | null;
  mimeType?: string | null;
  size?: number | null;
  s3Key?: string | null;
  s3Bucket?: string | null;
  localPath?: string | null;
  expiresAt?: Date | null;
  clickCount: number;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ShortLinkSchema = new Schema<IShortLink>(
  {
    title: { type: String, required: true, trim: true },
    destinationUrl: { type: String, trim: true, default: '' },
    slug: { type: String, required: true, trim: true, lowercase: true },
    kind: { type: String, enum: ['url', 'file'], default: 'url' },
    fileStatus: { type: String, enum: ['pending', 'ready'], default: null },
    originalName: { type: String, default: null, trim: true },
    mimeType: { type: String, default: null, trim: true },
    size: { type: Number, default: null, min: 0 },
    s3Key: { type: String, default: null },
    s3Bucket: { type: String, default: null },
    localPath: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    clickCount: { type: Number, default: 0, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

ShortLinkSchema.index({ slug: 1 }, { unique: true });
ShortLinkSchema.index({ createdAt: -1 });

export const ShortLink = mongoose.model<IShortLink>('ShortLink', ShortLinkSchema);
