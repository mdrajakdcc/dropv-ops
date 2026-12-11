import { Router } from 'express';
import { legalController } from './legal.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { legalSlugParamsSchema, updateLegalPageSchema } from './legal.validator';

const readPerms = ['legal:read', 'legal:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['legal:update', 'legal:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(legalController.list.bind(legalController)));
router.get(
  '/:slug',
  requirePermission(...readPerms),
  validate(legalSlugParamsSchema, 'params'),
  asyncHandler(legalController.get.bind(legalController))
);
router.patch(
  '/:slug',
  requirePermission(...writePerms),
  validate(legalSlugParamsSchema, 'params'),
  validate(updateLegalPageSchema),
  asyncHandler(legalController.update.bind(legalController))
);

export default router;
