import { Router } from 'express';
import { eventController } from './event.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { slugParamsSchema } from './event.validator';

const router = Router();

router.get('/', asyncHandler(eventController.listPublic.bind(eventController)));
router.get(
  '/:slug',
  validate(slugParamsSchema, 'params'),
  asyncHandler(eventController.getPublic.bind(eventController))
);

export default router;
