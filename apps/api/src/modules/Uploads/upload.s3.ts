import fs from 'fs';
import path from 'path';
import {
  DeleteObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  GetObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not configured`);
  }
  return value;
}

let client: S3Client | null = null;

export function isS3Configured(): boolean {
  return Boolean(process.env.AWS_S3_BUCKET?.trim());
}

export function getS3Bucket(): string {
  return requireEnv('AWS_S3_BUCKET');
}

export function getS3Region(): string {
  return process.env.AWS_REGION?.trim() || process.env.AWS_DEFAULT_REGION?.trim() || 'us-east-1';
}

export function getUploadPresignExpiresSec(): number {
  const raw = Number(process.env.AWS_S3_UPLOAD_PRESIGN_EXPIRES_SEC || 300);
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 3600) : 300;
}

export function getDownloadPresignExpiresSec(): number {
  const raw = Number(process.env.AWS_S3_DOWNLOAD_PRESIGN_EXPIRES_SEC || 900);
  return Number.isFinite(raw) && raw > 0 ? Math.min(raw, 86400) : 900;
}

export function getMaxUploadBytes(): number {
  return MAX_UPLOAD_BYTES;
}

export function getS3Client(): S3Client {
  if (!client) {
    client = new S3Client({
      region: getS3Region(),
      // Without this the SDK bakes an empty-body CRC32 into presigned PUT URLs,
      // which the browser upload can never satisfy.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return client;
}

export function sanitizeFilename(originalName: string): string {
  const base = originalName.split(/[/\\]/).pop() || 'file';
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'file';
}

/** Multer historically decodes headers as latin1; Mac filenames are UTF-8. */
export function decodeOriginalFilename(originalName?: string | null): string {
  const raw = String(originalName || 'file');
  try {
    const decoded = Buffer.from(raw, 'latin1').toString('utf8').trim();
    return decoded || raw;
  } catch {
    return raw;
  }
}

const EXT_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.pdf': 'application/pdf',
};

/** Finder/Safari often send an empty type or application/octet-stream. */
export function inferContentType(originalName: string, mimeType?: string | null): string {
  const mime = (mimeType || '').split(';')[0]!.trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream' && mime !== 'binary/octet-stream') {
    return mime;
  }
  const ext = path.extname(originalName || '').toLowerCase();
  return EXT_MIME[ext] || mime || 'application/octet-stream';
}

export function buildS3Key(opts: {
  jobId?: string | null;
  leadId?: string | null;
  channelId?: string | null;
  shortLinkId?: string | null;
  folder?: string | null;
  filename: string;
}): string {
  const scope = opts.folder
    ? opts.folder
    : opts.jobId
      ? `jobs/${opts.jobId}`
      : opts.leadId
        ? `leads/${opts.leadId}`
        : opts.channelId
          ? `chat/${opts.channelId}`
          : opts.shortLinkId
            ? `short-links/${opts.shortLinkId}`
            : 'misc';
  return `uploads/${scope}/${opts.filename}`;
}

export async function createPresignedPutUrl(opts: {
  key: string;
  contentType: string;
}): Promise<string> {
  // Sign Content-Type only; size is verified via HeadObject on complete.
  // Including ContentLength in the signature often breaks browser PUTs.
  const command = new PutObjectCommand({
    Bucket: getS3Bucket(),
    Key: opts.key,
    ContentType: opts.contentType,
  });
  return getSignedUrl(getS3Client(), command, {
    expiresIn: getUploadPresignExpiresSec(),
  });
}

export async function createPresignedGetUrl(key: string, bucket?: string | null): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: bucket || getS3Bucket(),
    Key: key,
  });
  return getSignedUrl(getS3Client(), command, {
    expiresIn: getDownloadPresignExpiresSec(),
  });
}

export function contentDispositionAttachment(filename: string): string {
  const safe = sanitizeFilename(filename);
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${safe}"; filename*=UTF-8''${encoded}`;
}

export async function createPresignedDownloadUrl(opts: {
  key: string;
  bucket?: string | null;
  filename: string;
}): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: opts.bucket || getS3Bucket(),
    Key: opts.key,
    ResponseContentDisposition: contentDispositionAttachment(opts.filename),
  });
  return getSignedUrl(getS3Client(), command, {
    expiresIn: getDownloadPresignExpiresSec(),
  });
}

export async function headUploadedObject(key: string, bucket?: string | null) {
  return getS3Client().send(
    new HeadObjectCommand({
      Bucket: bucket || getS3Bucket(),
      Key: key,
    })
  );
}

export async function objectExists(key: string, bucket?: string | null): Promise<boolean> {
  try {
    await headUploadedObject(key, bucket);
    return true;
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode || err?.statusCode;
    if (status === 404 || err?.name === 'NotFound' || err?.Code === 'NotFound' || err?.name === 'NoSuchKey') {
      return false;
    }
    throw err;
  }
}

export async function getObjectBuffer(key: string, bucket?: string | null): Promise<Buffer> {
  const out = await getS3Client().send(
    new GetObjectCommand({
      Bucket: bucket || getS3Bucket(),
      Key: key,
    })
  );
  if (!out.Body) {
    throw new Error('empty object');
  }
  return Buffer.from(await out.Body.transformToByteArray());
}

export async function putObjectBuffer(opts: {
  key: string;
  body: Buffer;
  contentType: string;
}): Promise<{ bucket: string; key: string }> {
  const bucket = getS3Bucket();
  await getS3Client().send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: opts.key,
      Body: opts.body,
      ContentType: opts.contentType,
    })
  );
  return { bucket, key: opts.key };
}

/** Stream a file from disk to S3 so large QR uploads do not sit in memory. */
export async function putObjectFile(opts: {
  key: string;
  filePath: string;
  contentType: string;
  contentLength?: number;
}): Promise<{ bucket: string; key: string }> {
  const bucket = getS3Bucket();
  const body = fs.createReadStream(opts.filePath);
  try {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: opts.key,
        Body: body,
        ContentType: opts.contentType,
        ...(opts.contentLength != null ? { ContentLength: opts.contentLength } : {}),
      })
    );
  } finally {
    body.destroy();
  }
  return { bucket, key: opts.key };
}

export async function deleteS3Object(key: string, bucket?: string | null) {
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: bucket || getS3Bucket(),
      Key: key,
    })
  );
}
