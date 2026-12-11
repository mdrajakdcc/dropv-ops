import { Request } from 'express';
import { getObjectBuffer, objectExists, putObjectBuffer } from './upload.s3';

export const PREVIEW_SUFFIX = '.preview.jpg';

export function previewObjectKey(s3Key: string) {
  return `${s3Key}${PREVIEW_SUFFIX}`;
}

export function isPreviewQuery(req: Request) {
  const q = String(req.query.preview || '').toLowerCase();
  return q === '1' || q === 'true' || q === 'yes';
}

function looksLikeImage(mimeType?: string | null, filename?: string) {
  if (mimeType?.startsWith('image/')) return true;
  return /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(filename || '');
}

export async function makeJpegPreview(buffer: Buffer): Promise<Buffer | null> {
  try {
    const sharp = (await import('sharp')).default;
    return await sharp(buffer, { failOn: 'none', sequentialRead: true })
      .rotate()
      .resize(720, 720, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 70, mozjpeg: true })
      .toBuffer();
  } catch {
    return null;
  }
}

export async function writeJpegPreview(s3Key: string, body: Buffer): Promise<void> {
  const preview = await makeJpegPreview(body);
  if (!preview) return;
  await putObjectBuffer({
    key: previewObjectKey(s3Key),
    body: preview,
    contentType: 'image/jpeg',
  });
}

export async function resolveCatalogFileKey(opts: {
  s3Key: string;
  s3Bucket?: string | null;
  mimeType?: string | null;
  filename?: string;
  preview: boolean;
}): Promise<string> {
  if (!opts.preview || !looksLikeImage(opts.mimeType, opts.filename)) return opts.s3Key;
  const key = previewObjectKey(opts.s3Key);
  if (await objectExists(key, opts.s3Bucket)) return key;
  try {
    const original = await getObjectBuffer(opts.s3Key, opts.s3Bucket);
    const preview = await makeJpegPreview(original);
    if (!preview) return opts.s3Key;
    await putObjectBuffer({ key, body: preview, contentType: 'image/jpeg' });
    return key;
  } catch {
    return opts.s3Key;
  }
}
