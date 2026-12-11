import { Router } from 'express';
import multer from 'multer';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { validate } from '../../core/middlewares/validate';
import { HttpException } from '../../core/error-handlers/httpException';
import { getMaxUploadBytes } from '../Uploads/upload.s3';
import { feedController } from './feed.controller';
import { createCommentSchema, createPostSchema, idParamsSchema, postsQuerySchema, reactionSchema, updateProfileSchema } from './feed.validator';

const router = Router();
router.use(jwtBearerAuth());

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: getMaxUploadBytes(), files: 1 },
});

function singleFile(req: any, res: any, next: any) {
  memoryUpload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new HttpException(400, 'file_too_large', `File exceeds the ${getMaxUploadBytes()} byte limit`));
      }
      return next(new HttpException(400, 'upload_error', err.message));
    }
    return next(err);
  });
}

router.get('/posts', validate(postsQuerySchema, 'query'), asyncHandler(feedController.listPosts.bind(feedController)));
router.get(
  '/posts/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.getPost.bind(feedController))
);
router.post('/posts', validate(createPostSchema), asyncHandler(feedController.createPost.bind(feedController)));
router.delete(
  '/posts/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.deletePost.bind(feedController))
);
router.get(
  '/posts/:id/comments',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.listComments.bind(feedController))
);
router.post(
  '/posts/:id/comments',
  validate(idParamsSchema, 'params'),
  validate(createCommentSchema),
  asyncHandler(feedController.createComment.bind(feedController))
);
router.delete(
  '/comments/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.deleteComment.bind(feedController))
);
router.post(
  '/posts/:id/reactions',
  validate(idParamsSchema, 'params'),
  validate(reactionSchema),
  asyncHandler(feedController.toggleReaction.bind(feedController))
);
router.post('/uploads', singleFile, asyncHandler(feedController.upload.bind(feedController)));
router.post('/avatar', singleFile, asyncHandler(feedController.uploadAvatar.bind(feedController)));
router.post('/cover', singleFile, asyncHandler(feedController.uploadCover.bind(feedController)));
router.get(
  '/people/:id',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.getPerson.bind(feedController))
);
router.patch('/profile', validate(updateProfileSchema), asyncHandler(feedController.updateProfile.bind(feedController)));
router.get('/notifications', asyncHandler(feedController.listNotifications.bind(feedController)));
router.post(
  '/notifications/read-all',
  asyncHandler(feedController.markAllNotificationsRead.bind(feedController))
);
router.post(
  '/notifications/:id/read',
  validate(idParamsSchema, 'params'),
  asyncHandler(feedController.markNotificationRead.bind(feedController))
);

export default router;
