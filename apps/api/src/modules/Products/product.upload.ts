import { Request, Response } from 'express';
import { decodeOriginalFilename, getMaxUploadBytes, inferContentType } from '../Uploads/upload.s3';
import { sendCatalogFile, storeCatalogFile } from '../Uploads/upload.catalog';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

export const PRODUCT_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const PRODUCT_PDF_TYPES = new Set(['application/pdf']);
const MAX_PRODUCT_FILE_BYTES = getMaxUploadBytes();

export function publicProductFilePath(filename: string) {
  return `/api/v1/public/products/file?name=${encodeURIComponent(filename)}`;
}

export function publicProductFileUrl(filename: string) {
  const base = (process.env.OPS_WEB_URL || process.env.OPS_API_PUBLIC_URL || '').replace(/\/$/, '');
  const path = publicProductFilePath(filename);
  return base ? `${base}${path}` : path;
}

export async function uploadProductImage(req: Request, res: Response) {
  const file = (req as Request & { file?: Express.Multer.File }).file;
  if (!file?.buffer?.length) {
    throw new HttpException(400, 'file_required', 'Choose a file to upload');
  }
  if (file.size > MAX_PRODUCT_FILE_BYTES) {
    throw new HttpException(400, 'file_too_large', 'File must be 100 MB or smaller');
  }

  const originalName = decodeOriginalFilename(file.originalname);
  const mimeType = inferContentType(originalName, file.mimetype);
  const isPdf = PRODUCT_PDF_TYPES.has(mimeType) || originalName.toLowerCase().endsWith('.pdf');
  const isImage = PRODUCT_IMAGE_TYPES.has(mimeType) || mimeType.startsWith('image/');
  if (!isPdf && !isImage) {
    throw new HttpException(400, 'invalid_type', 'Upload a JPEG, PNG, GIF, WebP image, or a PDF');
  }

  const contentType = isPdf ? 'application/pdf' : mimeType || 'image/jpeg';
  const doc = await storeCatalogFile({
    folder: 'products',
    kind: 'product',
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
    after: { kind: 'product', filename, s3Key },
  });

  const url = publicProductFileUrl(filename);
  res.status(201).json({
    success: true,
    data: {
      _id: doc._id.toString(),
      filename,
      originalName,
      mimeType: doc.mimeType,
      size: doc.size,
      s3Key,
      url,
    },
  });
}

export async function redirectProductFile(req: Request, res: Response) {
  await sendCatalogFile(req, res, 'Product file not found');
}
