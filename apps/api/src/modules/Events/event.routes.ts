import { Router } from 'express';
import { eventController } from './event.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { createEventSchema, updateEventSchema, idParamsSchema } from './event.validator';

const readPerms = ['events:read', 'events:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['events:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(eventController.list.bind(eventController)));
router.post(
  '/',
  requirePermission('events:create', ...writePerms),
  validate(createEventSchema),
  asyncHandler(eventController.create.bind(eventController))
);
router.patch(
  '/:id',
  requirePermission('events:update', ...writePerms),
  validate(idParamsSchema, 'params'),
  validate(updateEventSchema),
  asyncHandler(eventController.update.bind(eventController))
);
router.delete(
  '/:id',
  requirePermission('events:delete', ...writePerms),
  validate(idParamsSchema, 'params'),
  asyncHandler(eventController.remove.bind(eventController))
);

export default router;
