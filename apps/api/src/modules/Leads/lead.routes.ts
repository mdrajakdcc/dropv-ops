import { Router } from 'express';
import { leadController } from './lead.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import {
  createLeadSchema,
  updateLeadSchema,
  winLeadSchema,
  idParamsSchema,
  assignLeadSchema,
  leadPaymentSchema,
} from './lead.validator';

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/',
  requirePermission('leads:read', 'leads:read_own'),
  asyncHandler(leadController.list.bind(leadController))
);
router.get(
  '/:id',
  requirePermission('leads:read', 'leads:read_own'),
  validate(idParamsSchema, 'params'),
  asyncHandler(leadController.getById.bind(leadController))
);
router.post(
  '/',
  requirePermission('leads:create'),
  validate(createLeadSchema),
  asyncHandler(leadController.create.bind(leadController))
);
router.patch(
  '/:id',
  requirePermission('leads:update', 'leads:update_own'),
  validate(idParamsSchema, 'params'),
  validate(updateLeadSchema),
  asyncHandler(leadController.update.bind(leadController))
);
router.patch(
  '/:id/payment',
  requirePermission('leads:update', 'leads:update_own', 'jobs:update'),
  validate(idParamsSchema, 'params'),
  validate(leadPaymentSchema),
  asyncHandler(leadController.updatePayment.bind(leadController))
);
router.post(
  '/:id/assign',
  requirePermission('leads:assign'),
  validate(idParamsSchema, 'params'),
  validate(assignLeadSchema),
  asyncHandler(leadController.assign.bind(leadController))
);
router.post(
  '/:id/win',
  requirePermission('leads:update', 'leads:update_own', 'leads:approve'),
  validate(idParamsSchema, 'params'),
  validate(winLeadSchema),
  asyncHandler(leadController.win.bind(leadController))
);

export default router;
