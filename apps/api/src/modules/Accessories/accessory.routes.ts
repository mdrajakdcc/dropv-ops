import { Router } from 'express';
import { accessoryController } from './accessory.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import {
  createAccessorySchema,
  updateAccessorySchema,
  idParamsSchema,
} from './accessory.validator';

const readPerms = ['accessories:read', 'accessories:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['accessories:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(accessoryController.list.bind(accessoryController)));
router.post(
  '/',
  requirePermission('accessories:create', ...writePerms),
  validate(createAccessorySchema),
  asyncHandler(accessoryController.create.bind(accessoryController))
);
router.patch(
  '/:id',
  requirePermission('accessories:update', ...writePerms),
  validate(idParamsSchema, 'params'),
  validate(updateAccessorySchema),
  asyncHandler(accessoryController.update.bind(accessoryController))
);
router.delete(
  '/:id',
  requirePermission('accessories:delete', ...writePerms),
  validate(idParamsSchema, 'params'),
  asyncHandler(accessoryController.remove.bind(accessoryController))
);

export default router;
