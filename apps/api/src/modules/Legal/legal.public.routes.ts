import { Router } from 'express';
import { legalController } from './legal.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { legalSlugParamsSchema } from './legal.validator';

const router = Router();

router.get('/', asyncHandler(legalController.listPublic.bind(legalController)));
router.get(
  '/:slug',
  validate(legalSlugParamsSchema, 'params'),
  asyncHandler(legalController.getPublic.bind(legalController))
);

export default router;
