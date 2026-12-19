import { Request, Response } from 'express';
import { decodeOriginalFilename, getMaxUploadBytes, inferContentType } from '../Uploads/upload.s3';
import { sendCatalogFile, storeCatalogFile } from '../Uploads/upload.catalog';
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
const WEBSITE_VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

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
  const isVideo = WEBSITE_VIDEO_TYPES.has(mimeType) || /\.(mp4|webm|mov)$/i.test(originalName);
  if (!isPdf && !isImage && !isVideo) {
    throw new HttpException(400, 'invalid_type', 'Upload a JPEG, PNG, GIF, WebP image, an MP4/WebM video, or a PDF');
  }

  const contentType = isPdf ? 'application/pdf' : mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const doc = await storeCatalogFile({
    folder: 'website',
    kind: 'website',
    buffer: file.buffer,
    originalName,
    contentType,
    uploadedBy: req.user.id,
  });
  const { filename, s3Key } = doc;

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
  await sendCatalogFile(req, res, 'Website file not found');
}
