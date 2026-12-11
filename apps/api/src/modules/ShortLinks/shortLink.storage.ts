import fs from 'fs';
import path from 'path';
import { logger } from '../../core/logger';
import { deleteS3Object } from '../Uploads/upload.s3';
import type { IShortLink } from './shortLink.model';

export function localUploadRoot() {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
}

export function localShortLinkDir() {
  return path.join(localUploadRoot(), 'short-links');
}

export function resolveLocalShortLinkPath(relativePath: string) {
  const root = localUploadRoot();
  const abs = path.resolve(root, relativePath);
  if (!abs.startsWith(root + path.sep) && abs !== root) {
    return null;
  }
  return abs;
}

export async function deleteStoredFile(item: IShortLink) {
  if (item.kind !== 'file') return;

  if (item.s3Key) {
    try {
      await deleteS3Object(item.s3Key, item.s3Bucket);
    } catch (err: any) {
      logger.warn(`[short-links] failed to delete S3 object ${item.s3Key}: ${err?.message || err}`);
    }
  }

  if (item.localPath) {
    const abs = resolveLocalShortLinkPath(item.localPath);
    if (abs) {
      await fs.promises.unlink(abs).catch(() => undefined);
    }
  }
}
