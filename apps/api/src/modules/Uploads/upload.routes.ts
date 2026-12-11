import { Router, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { z } from 'zod';
import { Upload, UploadKind } from './upload.model';
import {
  buildS3Key,
  createPresignedGetUrl,
  createPresignedPutUrl,
  getMaxUploadBytes,
  getS3Bucket,
  getUploadPresignExpiresSec,
  headUploadedObject,
  isS3Configured,
  putObjectBuffer,
  sanitizeFilename,
} from './upload.s3';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { writeAudit } from '../Audit/audit.service';
import { ensureChecklists } from '../Jobs/job.rules';
import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';

const objectId = z
  .string()
  .regex(/^[a-fA-F0-9]{24}$/, 'Invalid id');

const kindSchema = z.enum([
  'mechanical_photo',
  'hardware_photo',
  'software_photo',
  'delivery_photo',
  'document',
  'other',
  'chat',
  'product',
]);

const presignSchema = z.object({
  originalName: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(200),
  size: z.number().int().positive().max(getMaxUploadBytes()),
  kind: kindSchema.default('other'),
  jobId: objectId.optional().nullable(),
  leadId: objectId.optional().nullable(),
});

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes(), files: 1 },
});

const router = Router();
router.use(jwtBearerAuth());

function localUploadRoot() {
  return path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
}

function mimeCompatible(expected: string, actual?: string | null): boolean {
  if (!actual) return true;
  const a = actual.split(';')[0]!.trim().toLowerCase();
  const e = (expected || '').split(';')[0]!.trim().toLowerCase();
  if (!e || a === e) return true;
  // Browsers/S3 often rewrite empty or generic types
  if (a === 'application/octet-stream' || e === 'application/octet-stream') return true;
  if (a === 'binary/octet-stream' || e === 'binary/octet-stream') return true;
  if (a.startsWith('image/') && e.startsWith('image/')) return true;
  return false;
}

async function applyChecklistSideEffects(jobId: string, _kind: UploadKind, _userId: string) {
  // Make sure box-prep checklists exist once files start arriving on a job
  await ensureChecklists(jobId);
}

async function withDownloadUrl(doc: InstanceType<typeof Upload>) {
  const json = doc.toObject();
  if (json.s3Key) {
    json.path = await createPresignedGetUrl(json.s3Key, json.s3Bucket);
  }
  return json;
}

router.get(
  '/',
  requirePermission('uploads:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {
      status: { $ne: 'pending' },
    };
    if (req.query.jobId) filter.jobId = req.query.jobId;
    if (req.query.leadId) filter.leadId = req.query.leadId;
    const items = await Upload.find(filter).sort({ createdAt: -1 });
    const data = await Promise.all(items.map((item) => withDownloadUrl(item)));
    res.json({ success: true, data });
  })
);

/**
 * Direct multipart upload (preferred). Browser → API → S3/local.
 * Avoids browser CORS issues with presigned S3 PUTs.
 */
router.post(
  '/',
  requirePermission('uploads:create'),
  (req, res, next) => {
    memoryUpload.single('file')(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new HttpException(400, 'file_too_large', `File exceeds the ${getMaxUploadBytes()} byte limit`)
          );
        }
        return next(new HttpException(400, 'upload_error', err.message));
      }
      return next(err);
    });
  },
  asyncHandler(async (req: Request, res: Response) => {
    const file = req.file;
    if (!file?.buffer?.length) {
      throw new HttpException(400, 'file_required', 'Choose a file to upload');
    }

    const kindParsed = kindSchema.safeParse(req.body?.kind || 'other');
    if (!kindParsed.success) {
      throw new HttpException(400, 'invalid_kind', 'Invalid upload kind');
    }
    const kind = kindParsed.data as UploadKind;

    const jobIdRaw = typeof req.body?.jobId === 'string' ? req.body.jobId.trim() : '';
    const leadIdRaw = typeof req.body?.leadId === 'string' ? req.body.leadId.trim() : '';
    if (jobIdRaw && !objectId.safeParse(jobIdRaw).success) {
      throw new HttpException(400, 'invalid_job', 'Invalid job id');
    }
    if (leadIdRaw && !objectId.safeParse(leadIdRaw).success) {
      throw new HttpException(400, 'invalid_lead', 'Invalid lead id');
    }

    const originalName = file.originalname || 'file';
    const mimeType = file.mimetype || 'application/octet-stream';
    const safeName = sanitizeFilename(originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;

    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let filePath = '';

    try {
      s3Bucket = getS3Bucket();
      s3Key = buildS3Key({
        jobId: jobIdRaw || null,
        leadId: leadIdRaw || null,
        filename,
      });
      await putObjectBuffer({
        key: s3Key,
        body: file.buffer,
        contentType: mimeType,
      });
      filePath = `s3://${s3Bucket}/${s3Key}`;
    } catch (err: any) {
      if (isS3Configured()) {
        logger.error(`[uploads] S3 put failed for ${filename}: ${err?.message || err}`);
        throw new HttpException(502, 'storage_failed', err?.message || 'Could not store file in S3');
      }
      const root = localUploadRoot();
      await fs.promises.mkdir(root, { recursive: true });
      await fs.promises.writeFile(path.join(root, filename), file.buffer);
      s3Key = null;
      s3Bucket = null;
      filePath = `/uploads/${filename}`;
    }

    const doc = await Upload.create({
      jobId: jobIdRaw || null,
      leadId: leadIdRaw || null,
      kind,
      status: 'completed',
      filename,
      originalName,
      mimeType,
      size: file.size,
      path: filePath,
      s3Key,
      s3Bucket,
      uploadedBy: req.user.id,
      expiresAt: null,
    });

    if (doc.jobId) {
      await applyChecklistSideEffects(String(doc.jobId), doc.kind, req.user.id);
    }

    await writeAudit({
      req,
      action: 'create',
      resource: 'uploads',
      resourceId: doc._id.toString(),
      after: { kind: doc.kind, filename: doc.filename, s3Key: doc.s3Key, path: doc.path },
    });

    const data = await withDownloadUrl(doc);
    res.status(201).json({ success: true, data });
  })
);

router.post(
  '/presign',
  requirePermission('uploads:create'),
  validate(presignSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as z.infer<typeof presignSchema>;
    const safeName = sanitizeFilename(body.originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;
    const s3Bucket = getS3Bucket();
    const s3Key = buildS3Key({
      jobId: body.jobId || null,
      leadId: body.leadId || null,
      filename,
    });

    const expiresIn = getUploadPresignExpiresSec();
    const expiresAt = new Date(Date.now() + expiresIn * 1000 + 60_000);

    const doc = await Upload.create({
      jobId: body.jobId || null,
      leadId: body.leadId || null,
      kind: body.kind,
      status: 'pending',
      filename,
      originalName: body.originalName,
      mimeType: body.mimeType,
      size: body.size,
      path: '',
      s3Key,
      s3Bucket,
      uploadedBy: req.user.id,
      expiresAt,
    });

    const uploadUrl = await createPresignedPutUrl({
      key: s3Key,
      contentType: body.mimeType,
    });

    res.status(201).json({
      success: true,
      data: {
        uploadId: doc._id.toString(),
        uploadUrl,
        headers: {
          'Content-Type': body.mimeType,
        },
        key: s3Key,
        expiresIn,
      },
    });
  })
);

router.post(
  '/:id/complete',
  requirePermission('uploads:create'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await Upload.findById(req.params.id);
    if (!doc) {
      res.status(404).json({ success: false, message: 'Upload not found' });
      return;
    }
    if (String(doc.uploadedBy) !== String(req.user.id)) {
      res.status(403).json({ success: false, message: 'Not allowed to complete this upload' });
      return;
    }
    if (doc.status === 'completed') {
      const data = await withDownloadUrl(doc);
      res.json({ success: true, data });
      return;
    }
    if (!doc.s3Key) {
      res.status(422).json({ success: false, message: 'Upload is missing S3 key' });
      return;
    }

    let head;
    try {
      head = await headUploadedObject(doc.s3Key, doc.s3Bucket);
    } catch {
      res.status(422).json({
        success: false,
        message: 'File not found in S3. Upload the file with the presigned URL first.',
      });
      return;
    }

    const remoteSize = head.ContentLength ?? 0;
    if (remoteSize <= 0) {
      res.status(422).json({
        success: false,
        message: 'Uploaded file is empty in S3',
      });
      return;
    }
    if (remoteSize > getMaxUploadBytes()) {
      res.status(422).json({
        success: false,
        message: `Uploaded file exceeds the ${getMaxUploadBytes()} byte limit`,
      });
      return;
    }
    // Allow small size drift (some clients / proxies alter Content-Length reporting)
    if (doc.size > 0 && Math.abs(remoteSize - doc.size) > 1024) {
      res.status(422).json({
        success: false,
        message: `Uploaded size mismatch (expected ${doc.size}, got ${remoteSize})`,
      });
      return;
    }
    if (!mimeCompatible(doc.mimeType, head.ContentType)) {
      res.status(422).json({
        success: false,
        message: `Uploaded content type mismatch (expected ${doc.mimeType}, got ${head.ContentType})`,
      });
      return;
    }

    // Prefer the size S3 actually stored
    doc.size = remoteSize;
    if (head.ContentType) {
      doc.mimeType = head.ContentType.split(';')[0]!.trim() || doc.mimeType;
    }
    doc.status = 'completed';
    doc.expiresAt = null;
    doc.path = `s3://${doc.s3Bucket}/${doc.s3Key}`;
    await doc.save();

    if (doc.jobId) {
      await applyChecklistSideEffects(String(doc.jobId), doc.kind, req.user.id);
    }

    await writeAudit({
      req,
      action: 'create',
      resource: 'uploads',
      resourceId: doc._id.toString(),
      after: { kind: doc.kind, filename: doc.filename, s3Key: doc.s3Key },
    });

    const data = await withDownloadUrl(doc);
    res.status(201).json({ success: true, data });
  })
);

export default router;
