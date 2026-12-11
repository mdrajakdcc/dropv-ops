import mongoose, { Document, Schema } from 'mongoose';

export type UploadKind =
  | 'mechanical_photo'
  | 'hardware_photo'
  | 'software_photo'
  | 'delivery_photo'
  | 'document'
  | 'other'
  | 'chat'
  | 'feed'
  | 'avatar'
  | 'cover'
  | 'product'
  | 'website';
export type UploadStatus = 'pending' | 'completed';

export interface IUpload extends Document {
  _id: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId | null;
  leadId?: mongoose.Types.ObjectId | null;
  channelId?: mongoose.Types.ObjectId | null;
  kind: UploadKind;
  status: UploadStatus;
  filename: string;
  originalName: string;
  mimeType: string;
  size: number;
  path: string;
  s3Key?: string | null;
  s3Bucket?: string | null;
  uploadedBy: mongoose.Types.ObjectId;
  expiresAt?: Date | null;
  createdAt: Date;
}

const UploadSchema = new Schema<IUpload>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    leadId: { type: Schema.Types.ObjectId, ref: 'Lead', default: null },
    channelId: { type: Schema.Types.ObjectId, ref: 'ChatChannel', default: null },
    kind: {
      type: String,
      enum: ['mechanical_photo', 'hardware_photo', 'software_photo', 'delivery_photo', 'document', 'other', 'chat', 'feed', 'avatar', 'cover', 'product', 'website'],
      default: 'other',
    },
    status: {
      type: String,
      enum: ['pending', 'completed'],
      default: 'completed',
      index: true,
    },
    filename: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    path: { type: String, default: '' },
    s3Key: { type: String, default: null },
    s3Bucket: { type: String, default: null },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    expiresAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Auto-delete abandoned pending uploads after expiresAt
UploadSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, sparse: true });

export const Upload = mongoose.model<IUpload>('Upload', UploadSchema);
