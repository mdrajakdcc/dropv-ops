import { Router } from 'express';
import { subscriptionController } from './subscription.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import {
  createSubscriptionSchema,
  updateSubscriptionSchema,
  idParamsSchema,
} from './subscription.validator';

const readPerms = ['subscriptions:read', 'subscriptions:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['subscriptions:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(subscriptionController.list.bind(subscriptionController)));
router.post(
  '/',
  requirePermission('subscriptions:create', ...writePerms),
  validate(createSubscriptionSchema),
  asyncHandler(subscriptionController.create.bind(subscriptionController))
);
router.patch(
  '/:id',
  requirePermission('subscriptions:update', ...writePerms),
  validate(idParamsSchema, 'params'),
  validate(updateSubscriptionSchema),
  asyncHandler(subscriptionController.update.bind(subscriptionController))
);
router.delete(
  '/:id',
  requirePermission('subscriptions:delete', ...writePerms),
  validate(idParamsSchema, 'params'),
  asyncHandler(subscriptionController.remove.bind(subscriptionController))
);

export default router;
