import { Router } from 'express';
import { accessoryController } from './accessory.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { slugParamsSchema } from './accessory.validator';

const router = Router();

router.get('/', asyncHandler(accessoryController.listPublic.bind(accessoryController)));
router.get(
  '/:slug',
  validate(slugParamsSchema, 'params'),
  asyncHandler(accessoryController.getPublic.bind(accessoryController))
);

export default router;
