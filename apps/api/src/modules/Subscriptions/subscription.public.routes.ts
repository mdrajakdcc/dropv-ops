import { Router } from 'express';
import { subscriptionController } from './subscription.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { slugParamsSchema } from './subscription.validator';

const router = Router();

router.get('/', asyncHandler(subscriptionController.listPublic.bind(subscriptionController)));
router.get(
  '/:slug',
  validate(slugParamsSchema, 'params'),
  asyncHandler(subscriptionController.getPublic.bind(subscriptionController))
);

export default router;
