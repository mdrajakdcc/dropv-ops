import crypto from 'crypto';
import mongoose, { Document, Schema } from 'mongoose';

export type PublicTokenPurpose = 'schedule' | 'signature';

/** Single-purpose customer link (no login). Only the SHA-256 hash is stored. */
export interface IPublicToken extends Document {
  _id: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  purpose: PublicTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  revokedAt?: Date | null;
  createdAt: Date;
}

const PublicTokenSchema = new Schema<IPublicToken>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true, index: true },
    purpose: { type: String, enum: ['schedule', 'signature'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const PublicToken = mongoose.model<IPublicToken>('PublicToken', PublicTokenSchema);

export function hashToken(raw: string) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function ttlHours() {
  const n = Number(process.env.PUBLIC_LINK_TTL_HOURS || 336); // 14 days
  return Number.isFinite(n) && n > 0 ? n : 336;
}

export function customerPortalOrigin(): string {
  const raw =
    process.env.CUSTOMER_PORTAL_URL?.trim() ||
    process.env.OPS_WEB_URL?.trim() ||
    process.env.CORS_ORIGIN?.split(',')[0]?.trim() ||
    'https://ops.dropv.com';
  return raw.replace(/\/$/, '');
}

/**
 * Issue a fresh link for a job + purpose. Older unused links for the same purpose
 * are revoked so only the latest email works.
 */
export async function issuePublicLink(
  jobId: mongoose.Types.ObjectId | string,
  purpose: PublicTokenPurpose
): Promise<string> {
  await PublicToken.updateMany(
    { jobId, purpose, usedAt: null, revokedAt: null },
    { $set: { revokedAt: new Date() } }
  );
  const raw = crypto.randomBytes(24).toString('base64url');
  await PublicToken.create({
    jobId,
    purpose,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + ttlHours() * 3600 * 1000),
  });
  const path = purpose === 'schedule' ? 'schedule' : 'sign';
  return `${customerPortalOrigin()}/p/${path}/${raw}`;
}

/** Resolve a raw token; throws-free — returns null when invalid/expired/revoked. */
export async function resolvePublicToken(raw: string, purpose: PublicTokenPurpose) {
  if (!raw || raw.length < 16) return null;
  const doc = await PublicToken.findOne({ tokenHash: hashToken(raw), purpose });
  if (!doc || doc.revokedAt || doc.expiresAt.getTime() < Date.now()) return null;
  return doc;
}
