import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import type { Request, Response } from 'express';
import type mongoose from 'mongoose';
import { Upload, type IUpload, type UploadKind } from './upload.model';
import {
  buildS3Key,
  createPresignedGetUrl,
  getS3Bucket,
  isS3Configured,
  putObjectBuffer,
  sanitizeFilename,
} from './upload.s3';
import { isPreviewQuery, makeJpegPreview, resolveCatalogFileKey, writeJpegPreview } from './upload.preview';
import { HttpException } from '../../core/error-handlers/httpException';

/**
 * Catalog files (product and website images, PDFs) go to S3 when AWS_S3_BUCKET is set,
 * and otherwise to the project's upload folder: <UPLOAD_DIR>/<folder>/<filename>.
 * Either way they are served by the same public /file?name= routes.
 */
export type CatalogFolder = 'website' | 'products';

const LOCAL_PREVIEW_SUFFIX = '.preview.jpg';

export function uploadRoot() {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
}

export function catalogLocalDir(folder: CatalogFolder) {
  return path.join(uploadRoot(), folder);
}

export function catalogFilename(originalName: string) {
  return `${Date.now()}-${randomUUID()}-${sanitizeFilename(originalName)}`;
}

export function safeCatalogFilename(raw: string) {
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

/** Saves the file (S3 or local folder) and records it in the uploads collection. */
export async function storeCatalogFile(opts: {
  folder: CatalogFolder;
  kind: Extract<UploadKind, 'website' | 'product'>;
  buffer: Buffer;
  originalName: string;
  contentType: string;
  uploadedBy: mongoose.Types.ObjectId | string;
  filename?: string;
}): Promise<IUpload> {
  const filename = opts.filename || catalogFilename(opts.originalName);
  const isImage = opts.contentType.startsWith('image/');
  let filePath: string;
  let s3Key: string | null = null;
  let s3Bucket: string | null = null;

  if (isS3Configured()) {
    s3Bucket = getS3Bucket();
    s3Key = buildS3Key({ folder: opts.folder, filename });
    await putObjectBuffer({ key: s3Key, body: opts.buffer, contentType: opts.contentType });
    if (isImage) await writeJpegPreview(s3Key, opts.buffer).catch(() => undefined);
    filePath = `s3://${s3Bucket}/${s3Key}`;
  } else {
    const dir = catalogLocalDir(opts.folder);
    await fs.promises.mkdir(dir, { recursive: true });
    await fs.promises.writeFile(path.join(dir, filename), opts.buffer);
    if (isImage) {
      const preview = await makeJpegPreview(opts.buffer);
      if (preview) await fs.promises.writeFile(path.join(dir, filename + LOCAL_PREVIEW_SUFFIX), preview);
    }
    filePath = `/uploads/${opts.folder}/${filename}`;
  }

  return Upload.create({
    kind: opts.kind,
    status: 'completed',
    filename,
    originalName: opts.originalName,
    mimeType: opts.contentType,
    size: opts.buffer.length,
    path: filePath,
    s3Key,
    s3Bucket,
    uploadedBy: opts.uploadedBy,
    expiresAt: null,
  });
}

function localFileFor(doc: Pick<IUpload, 'path'>): string | null {
  const match = String(doc.path || '').match(/^\/uploads\/(.+)$/);
  if (!match) return null;
  const root = uploadRoot();
  const full = path.resolve(root, match[1]);
  if (!full.startsWith(root + path.sep)) return null;
  return full;
}

/** Serves a catalog file: a redirect to S3, or the file itself from the local upload folder. */
export async function sendCatalogFile(req: Request, res: Response, notFoundMessage: string) {
  const filename = safeCatalogFilename(String(req.query.name || req.params.filename || ''));
  const doc = await Upload.findOne({
    kind: { $in: ['product', 'website'] },
    filename,
    status: 'completed',
  }).select('s3Key s3Bucket mimeType filename path');
  if (!doc) throw new HttpException(404, 'not_found', notFoundMessage);

  const preview = isPreviewQuery(req);
  res.setHeader('Cache-Control', preview ? 'public, max-age=86400' : 'public, max-age=3600');
  // Images are embedded by the website, which runs on another origin.
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  if (doc.s3Key) {
    const key = await resolveCatalogFileKey({
      s3Key: doc.s3Key,
      s3Bucket: doc.s3Bucket,
      mimeType: doc.mimeType,
      filename: doc.filename,
      preview,
    });
    res.redirect(302, await createPresignedGetUrl(key, doc.s3Bucket));
    return;
  }

  const file = localFileFor(doc);
  if (!file || !fs.existsSync(file)) throw new HttpException(404, 'not_found', notFoundMessage);
  const previewFile = file + LOCAL_PREVIEW_SUFFIX;
  if (preview && fs.existsSync(previewFile)) {
    res.type('image/jpeg').sendFile(previewFile);
    return;
  }
  res.type(doc.mimeType || 'application/octet-stream').sendFile(file);
}
