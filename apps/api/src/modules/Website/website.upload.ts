import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { Upload, type UploadKind } from '../Uploads/upload.model';
import {
  buildS3Key,
  createPresignedGetUrl,
  decodeOriginalFilename,
  inferContentType,
  getMaxUploadBytes,
  getS3Bucket,
  isS3Configured,
  putObjectBuffer,
  sanitizeFilename,
} from '../Uploads/upload.s3';
import { isPreviewQuery, resolveCatalogFileKey, writeJpegPreview } from '../Uploads/upload.preview';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

export const WEBSITE_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const WEBSITE_PDF_TYPES = new Set(['application/pdf']);
const MAX_WEBSITE_FILE_BYTES = getMaxUploadBytes();
const CATALOG_FILE_KINDS: UploadKind[] = ['product', 'website'];

function safeFilename(raw: string) {
  let filename = raw.trim();
  try {
    filename = decodeURIComponent(filename);
  } catch {
    /* already decoded */
  }
  filename = filename.trim();
  if (!filename || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new HttpException(400, 'invalid_file', 'Invalid file name');
  }
  return filename;
}

export function publicWebsiteFilePath(filename: string) {
  // Query string so nginx static `*.jpg` rules cannot intercept catalog images.
  return `/api/v1/website/file?name=${encodeURIComponent(filename)}`;
}

export function publicWebsiteFileUrl(filename: string) {
  const base = (process.env.OPS_API_PUBLIC_URL || process.env.OPS_WEB_URL || '').replace(/\/$/, '');
  const path = publicWebsiteFilePath(filename);
  return base ? `${base}${path}` : path;
}

export async function uploadWebsiteFile(req: Request, res: Response) {
  if (!isS3Configured()) {
    throw new HttpException(
      503,
      's3_unavailable',
      'S3 is not configured. Set AWS_S3_BUCKET (and region/credentials) to upload website files.'
    );
  }

  const file = (req as Request & { file?: Express.Multer.File }).file;
  if (!file?.buffer?.length) {
    throw new HttpException(400, 'file_required', 'Choose a file to upload');
  }
  if (file.size > MAX_WEBSITE_FILE_BYTES) {
    throw new HttpException(400, 'file_too_large', 'File must be 100 MB or smaller');
  }

  const originalName = decodeOriginalFilename(file.originalname);
  const mimeType = inferContentType(originalName, file.mimetype);
  const isPdf = WEBSITE_PDF_TYPES.has(mimeType) || originalName.toLowerCase().endsWith('.pdf');
  const isImage = WEBSITE_IMAGE_TYPES.has(mimeType) || mimeType.startsWith('image/');
  if (!isPdf && !isImage) {
    throw new HttpException(400, 'invalid_type', 'Upload a JPEG, PNG, GIF, WebP image, or a PDF');
  }

  const filename = `${Date.now()}-${randomUUID()}-${sanitizeFilename(originalName)}`;
  const s3Bucket = getS3Bucket();
  const s3Key = buildS3Key({ folder: 'website', filename });
  const contentType = isPdf ? 'application/pdf' : mimeType || 'image/jpeg';

  await putObjectBuffer({
    key: s3Key,
    body: file.buffer,
    contentType,
  });
  if (isImage) {
    await writeJpegPreview(s3Key, file.buffer).catch(() => undefined);
  }

  const doc = await Upload.create({
    kind: 'website',
    status: 'completed',
    filename,
    originalName,
    mimeType: contentType,
    size: file.size,
    path: `s3://${s3Bucket}/${s3Key}`,
    s3Key,
    s3Bucket,
    uploadedBy: req.user.id,
    expiresAt: null,
  });

  await writeAudit({
    req,
    action: 'create',
    resource: 'uploads',
    resourceId: doc._id.toString(),
    after: { kind: 'website', filename, s3Key },
  });

  res.status(201).json({
    success: true,
    data: {
      _id: doc._id.toString(),
      filename,
      originalName,
      mimeType: doc.mimeType,
      size: doc.size,
      s3Key,
      url: publicWebsiteFileUrl(filename),
    },
  });
}

export async function redirectWebsiteFile(req: Request, res: Response) {
  const filename = safeFilename(String(req.query.name || req.params.filename || ''));

  const doc = await Upload.findOne({
    kind: { $in: CATALOG_FILE_KINDS },
    filename,
    status: 'completed',
  }).select('s3Key s3Bucket mimeType filename');

  if (!doc?.s3Key) {
    throw new HttpException(404, 'not_found', 'Website file not found');
  }

  const key = await resolveCatalogFileKey({
    s3Key: doc.s3Key,
    s3Bucket: doc.s3Bucket,
    mimeType: doc.mimeType,
    filename: doc.filename,
    preview: isPreviewQuery(req),
  });
  const url = await createPresignedGetUrl(key, doc.s3Bucket);
  res.setHeader('Cache-Control', isPreviewQuery(req) ? 'public, max-age=86400' : 'public, max-age=60');
  res.redirect(302, url);
}
