import fs from 'fs';
import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import { randomUUID } from 'crypto';
import { shortLinkController } from './shortLink.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { HttpException } from '../../core/error-handlers/httpException';
import { MAX_SHORT_LINK_FILE_BYTES } from './shortLink.constants';
import { localShortLinkDir } from './shortLink.storage';
import { createShortLinkSchema, idParamsSchema } from './shortLink.validator';
import { sanitizeFilename } from '../Uploads/upload.s3';

const diskUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      const dir = localShortLinkDir();
      fs.mkdirSync(dir, { recursive: true });
      cb(null, dir);
    },
    filename: (_req, file, cb) => {
      const safe = sanitizeFilename(file.originalname || 'file');
      cb(null, `${Date.now()}-${randomUUID()}-${safe}`);
    },
  }),
  limits: { fileSize: MAX_SHORT_LINK_FILE_BYTES, files: 1 },
});

function handleDiskUpload(req: Request, res: Response, next: NextFunction) {
  diskUpload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(
          new HttpException(
            400,
            'file_too_large',
            `File exceeds the ${MAX_SHORT_LINK_FILE_BYTES} byte limit`
          )
        );
      }
      return next(new HttpException(400, 'upload_error', err.message));
    }
    return next(err);
  });
}

const router = Router();
router.use(jwtBearerAuth());

router.get('/', asyncHandler(shortLinkController.list.bind(shortLinkController)));

router.post(
  '/',
  validate(createShortLinkSchema),
  asyncHandler(shortLinkController.create.bind(shortLinkController))
);

router.post(
  '/files',
  handleDiskUpload,
  asyncHandler(shortLinkController.uploadFile.bind(shortLinkController))
);

router.delete(
  '/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(shortLinkController.remove.bind(shortLinkController))
);

export default router;
