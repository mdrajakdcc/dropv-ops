import mongoose, { Document, Schema } from 'mongoose';

/** Every customer email attempt, shown on the job page */
export interface IEmailLog extends Document {
  _id: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId | null;
  event: string;
  to: string;
  subject: string;
  status: 'sent' | 'skipped' | 'failed' | 'disabled';
  messageId?: string;
  error?: string;
  /** Dedupe key: same key is only sent once (e.g. `${event}`) */
  dedupeKey?: string;
  triggeredBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
}

const EmailLogSchema = new Schema<IEmailLog>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null, index: true },
    event: { type: String, required: true },
    to: { type: String, required: true },
    subject: { type: String, required: true },
    status: { type: String, enum: ['sent', 'skipped', 'failed', 'disabled'], required: true },
    messageId: { type: String },
    error: { type: String },
    dedupeKey: { type: String },
    triggeredBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
EmailLogSchema.index({ jobId: 1, dedupeKey: 1 });

export const EmailLog = mongoose.model<IEmailLog>('EmailLog', EmailLogSchema);

/** Per-event on/off switch + optional ops BCC (single settings document) */
export interface IEmailSettings extends Document {
  key: 'customer_emails';
  disabledEvents: string[];
  bcc?: string;
}

const EmailSettingsSchema = new Schema<IEmailSettings>(
  {
    key: { type: String, required: true, unique: true, default: 'customer_emails' },
    disabledEvents: { type: [String], default: [] },
    bcc: { type: String, trim: true, lowercase: true },
  },
  { timestamps: true }
);

export const EmailSettings = mongoose.model<IEmailSettings>('EmailSettings', EmailSettingsSchema);

export async function getEmailSettings() {
  const existing = await EmailSettings.findOne({ key: 'customer_emails' });
  if (existing) return existing;
  return EmailSettings.create({
    key: 'customer_emails',
    disabledEvents: [],
    bcc: process.env.EMAIL_BCC_OPS?.trim() || undefined,
  });
}
