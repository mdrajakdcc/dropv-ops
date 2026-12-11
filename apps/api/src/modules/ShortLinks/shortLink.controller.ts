import { randomUUID } from 'crypto';
import fs from 'fs';
import { Request, Response } from 'express';
import { ShortLink } from './shortLink.model';
import { allocateSlug } from './shortLink.service';
import { deleteStoredFile } from './shortLink.storage';
import { uploadFileSchema } from './shortLink.validator';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import {
  buildS3Key,
  deleteS3Object,
  getS3Bucket,
  isS3Configured,
  putObjectFile,
  sanitizeFilename,
} from '../Uploads/upload.s3';

function isAdmin(req: Request) {
  return (req.user?.roles || []).includes('admin');
}

function isOwner(req: Request, createdBy?: { toString(): string } | null) {
  return Boolean(createdBy && req.user?.id && createdBy.toString() === req.user.id);
}

function canDeleteShortLink(req: Request, createdBy?: { toString(): string } | null) {
  return isAdmin(req) || isOwner(req, createdBy);
}

function readyFileOrUrlFilter() {
  return { $or: [{ kind: { $ne: 'file' } }, { fileStatus: 'ready' }] };
}

class ShortLinkController {
  async list(req: Request, res: Response) {
    const { page = '1', limit = '20', q } = req.query as Record<string, string>;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;
    const clauses: Record<string, unknown>[] = [readyFileOrUrlFilter()];

    if (q?.trim()) {
      const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      clauses.push({
        $or: [{ title: regex }, { slug: regex }, { destinationUrl: regex }, { originalName: regex }],
      });
    }

    const filter = { $and: clauses };

    const [items, total] = await Promise.all([
      ShortLink.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate('createdBy', 'name email'),
      ShortLink.countDocuments(filter),
    ]);

    res.json({ success: true, data: { items, total, page: pageNum, limit: limitNum } });
  }

  async create(req: Request, res: Response) {
    const allocated = await allocateSlug(req.body.slug);
    if (!allocated.ok) {
      if (allocated.reason === 'taken' || allocated.reason === 'reserved') {
        throw new HttpException(409, 'slug_taken', 'That short code is already in use');
      }
      throw new HttpException(500, 'slug_failed', 'Could not generate a unique short code');
    }

    const item = await ShortLink.create({
      title: req.body.title,
      destinationUrl: req.body.destinationUrl,
      slug: allocated.slug,
      kind: 'url',
      expiresAt: req.body.expiresAt ?? null,
      createdBy: req.user?.id || null,
    });

    await writeAudit({
      req,
      action: 'create',
      resource: 'short_links',
      resourceId: item._id.toString(),
      after: item.toObject() as unknown as Record<string, unknown>,
    });

    const populated = await ShortLink.findById(item._id).populate('createdBy', 'name email');
    res.status(201).json({ success: true, data: populated });
  }

  /**
   * Browser → API → S3/local. Avoids CORS on presigned S3 PUTs.
   */
  async uploadFile(req: Request, res: Response) {
    const file = req.file;
    if (!file?.path) {
      throw new HttpException(400, 'file_required', 'Choose a file to upload');
    }

    const parsed = uploadFileSchema.safeParse(req.body);
    if (!file.size) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new HttpException(400, 'empty_file', 'File is empty');
    }
    if (!parsed.success) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new HttpException(
        400,
        'invalid_title',
        parsed.error.issues[0]?.message || 'Title is required'
      );
    }
    req.body.title = parsed.data.title;

    const allocated = await allocateSlug();
    if (!allocated.ok) {
      await fs.promises.unlink(file.path).catch(() => undefined);
      throw new HttpException(500, 'slug_failed', 'Could not generate a unique short code');
    }

    const originalName = file.originalname || 'file';
    const mimeType = file.mimetype || 'application/octet-stream';
    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let localPath: string | null = `short-links/${file.filename}`;

    if (isS3Configured()) {
      try {
        const filename = `${Date.now()}-${randomUUID()}-${sanitizeFilename(originalName)}`;
        s3Bucket = getS3Bucket();
        s3Key = buildS3Key({ folder: 'short-links', filename });
        await putObjectFile({
          key: s3Key,
          filePath: file.path,
          contentType: mimeType,
          contentLength: file.size,
        });
        await fs.promises.unlink(file.path).catch(() => undefined);
        localPath = null;
      } catch {
        s3Key = null;
        s3Bucket = null;
      }
    }

    let item;
    try {
      item = await ShortLink.create({
        title: req.body.title,
        destinationUrl: '',
        slug: allocated.slug,
        kind: 'file',
        fileStatus: 'ready',
        originalName,
        mimeType,
        size: file.size,
        s3Key,
        s3Bucket,
        localPath,
        expiresAt: null,
        createdBy: req.user?.id || null,
      });
    } catch (err) {
      if (s3Key) {
        await deleteS3Object(s3Key, s3Bucket).catch(() => undefined);
      }
      if (localPath) {
        await fs.promises.unlink(file.path).catch(() => undefined);
      }
      throw err;
    }

    await writeAudit({
      req,
      action: 'create',
      resource: 'short_links',
      resourceId: item._id.toString(),
      after: item.toObject() as unknown as Record<string, unknown>,
    });

    const populated = await ShortLink.findById(item._id).populate('createdBy', 'name email');
    res.status(201).json({ success: true, data: populated });
  }

  async remove(req: Request, res: Response) {
    const item = await ShortLink.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Short link not found');

    if (!canDeleteShortLink(req, item.createdBy)) {
      throw new HttpException(403, 'forbidden', 'Only the creator or an admin can delete this');
    }

    await deleteStoredFile(item);
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'short_links',
      resourceId: item._id.toString(),
      before: item.toObject() as unknown as Record<string, unknown>,
    });

    res.json({ success: true, message: 'Short link deleted' });
  }
}

export const shortLinkController = new ShortLinkController();
