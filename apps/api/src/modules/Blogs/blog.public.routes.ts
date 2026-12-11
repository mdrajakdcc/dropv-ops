import { Router } from 'express';
import { blogController } from './blog.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { slugParamsSchema } from './blog.validator';

const router = Router();

router.get('/', asyncHandler(blogController.listPublic.bind(blogController)));
router.get(
  '/:slug',
  validate(slugParamsSchema, 'params'),
  asyncHandler(blogController.getPublic.bind(blogController))
);

export default router;
