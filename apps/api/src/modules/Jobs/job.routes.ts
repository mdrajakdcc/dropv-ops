import { Router } from 'express';
import { z } from 'zod';
import { jobController } from './job.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import {
  idParamsSchema,
  updateJobSchema,
  advanceStatusSchema,
  requestStatusSchema,
  decideStatusSchema,
  assignJobSchema,
  surveySchema,
  sendBackSchema,
  proposeSlotsSchema,
  confirmScheduleSchema,
  deliveryUpdateSchema,
  createJobSchema,
  publicSignatureSchema,
} from './job.validator';

const router = Router();
router.use(jwtBearerAuth());

const read = requirePermission('jobs:read', 'jobs:read_own');
const write = requirePermission('jobs:update', 'jobs:update_own');
const id = validate(idParamsSchema, 'params');
const h = (fn: keyof typeof jobController) =>
  asyncHandler((jobController[fn] as any).bind(jobController));

router.get('/', read, h('list'));
router.post('/', requirePermission('jobs:create'), validate(createJobSchema), h('create'));
router.get('/approvals/pending', requirePermission('jobs:approve'), h('listApprovals'));
router.get('/my-actions', read, h('myActions'));
router.get('/:id', read, id, h('getById'));
router.get('/:id/invoice', read, id, h('invoice'));
router.get('/:id/readiness', read, id, h('readiness'));
router.get('/:id/photos', read, id, h('photoSummary'));
router.patch('/:id', write, id, validate(updateJobSchema), h('update'));

// Pipeline
router.post('/:id/advance', write, id, validate(advanceStatusSchema), h('advanceStatus'));
router.post('/:id/send-back', write, id, validate(sendBackSchema), h('sendBack'));
router.post('/:id/assign', requirePermission('jobs:assign'), id, validate(assignJobSchema), h('assign'));
router.post('/:id/claim', write, id, h('claim'));

// Delivery
router.post(
  '/:id/delivery/propose-slots',
  requirePermission('schedules:update', 'jobs:update'),
  id,
  validate(proposeSlotsSchema),
  h('proposeSlots')
);
router.post(
  '/:id/delivery/confirm',
  requirePermission('schedules:update', 'jobs:update'),
  id,
  validate(confirmScheduleSchema),
  h('confirmSchedule')
);
router.post('/:id/delivery/status', write, id, validate(deliveryUpdateSchema), h('deliveryUpdate'));
router.post('/:id/signature/resend', write, id, h('resendSignature'));
router.get('/:id/signature/terms', read, id, h('signatureTerms'));
router.post('/:id/signature', write, id, validate(publicSignatureSchema), h('signInPerson'));

// Payments / device
router.post(
  '/:id/send-payment-link',
  requirePermission('jobs:update', 'integrations:manage'),
  id,
  validate(z.object({ forceNew: z.boolean().optional() })),
  h('sendPaymentLink')
);
router.post(
  '/:id/sync-stripe-payment',
  requirePermission('jobs:update', 'integrations:manage'),
  id,
  validate(z.object({ sessionId: z.string().optional() })),
  h('syncStripePayment')
);
router.post('/:id/provision', requirePermission('integrations:manage', 'jobs:update'), id, h('provision'));
router.post(
  '/:id/survey',
  requirePermission('surveys:update', 'jobs:update', 'jobs:update_own'),
  id,
  validate(surveySchema),
  h('submitSurvey')
);

// Legacy approval endpoints (410 Gone)
router.post('/:id/status-request', write, id, validate(requestStatusSchema), h('requestStatusChange'));
router.post(
  '/status-requests/:requestId/decide',
  requirePermission('jobs:approve'),
  validate(z.object({ requestId: z.string() }), 'params'),
  validate(decideStatusSchema),
  h('decideStatus')
);

export default router;
