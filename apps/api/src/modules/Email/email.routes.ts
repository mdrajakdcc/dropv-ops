import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { STAGE_META, type JobStatus } from '@dropv-ops/shared';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { validate } from '../../core/middlewares/validate';
import { HttpException } from '../../core/error-handlers/httpException';
import { EmailLog, getEmailSettings } from './email.model';
import {
  CUSTOMER_EMAIL_EVENTS,
  CUSTOMER_EMAIL_LABELS,
  renderCustomerEmail,
  sampleEmailContext,
  type CustomerEmailEvent,
} from './templates/customer';
import { sendCustomerEmail } from './email.service';
import { canAccessJob } from '../Jobs/job.controller';

const router = Router();
router.use(jwtBearerAuth());

/** Status each preview's tracker should show */
const PREVIEW_STATUS: Record<CustomerEmailEvent, JobStatus> = {
  order_received: 'order_received',
  order_confirmed: 'order_confirmed',
  box_prep_started: 'box_mechanical',
  mechanical_complete: 'box_hardware',
  hardware_complete: 'box_software',
  box_ready_pick_time: 'box_ready',
  delivery_scheduled: 'delivery_scheduled',
  out_for_delivery: 'out_for_delivery',
  delivery_failed: 'box_ready',
  delivered_sign: 'delivered',
  signature_reminder: 'delivered',
  completed: 'completed',
  payment_link: 'order_confirmed',
};

/** Catalogue of customer emails + their on/off state */
router.get(
  '/events',
  requirePermission('jobs:read', 'jobs:read_own'),
  asyncHandler(async (_req: Request, res: Response) => {
    const settings = await getEmailSettings();
    res.json({
      success: true,
      data: {
        bcc: settings.bcc || '',
        events: CUSTOMER_EMAIL_EVENTS.map((event) => ({
          event,
          ...CUSTOMER_EMAIL_LABELS[event],
          stage: STAGE_META[PREVIEW_STATUS[event]].label,
          enabled: !settings.disabledEvents.includes(event),
        })),
      },
    });
  })
);

router.put(
  '/settings',
  requirePermission('integrations:manage'),
  validate(
    z.object({
      disabledEvents: z.array(z.enum(CUSTOMER_EMAIL_EVENTS)).optional(),
      bcc: z.string().email().or(z.literal('')).optional(),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const settings = await getEmailSettings();
    if (req.body.disabledEvents) settings.disabledEvents = req.body.disabledEvents;
    if (req.body.bcc !== undefined) settings.bcc = req.body.bcc || undefined;
    await settings.save();
    res.json({ success: true, data: settings });
  })
);

/** Rendered HTML preview with sample data (open in a browser tab) */
router.get(
  '/previews/:event',
  requirePermission('jobs:read', 'jobs:read_own'),
  validate(z.object({ event: z.enum(CUSTOMER_EMAIL_EVENTS) }), 'params'),
  asyncHandler(async (req: Request, res: Response) => {
    const event = req.params.event as CustomerEmailEvent;
    const rendered = renderCustomerEmail(event, sampleEmailContext(PREVIEW_STATUS[event]));
    if (String(req.query.format || '') === 'json') {
      res.json({ success: true, data: rendered });
      return;
    }
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(rendered.html);
  })
);

/** Email history for a job */
router.get(
  '/logs',
  requirePermission('jobs:read', 'jobs:read_own'),
  validate(z.object({ jobId: z.string().regex(/^[a-f0-9]{24}$/i) }), 'query'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!(await canAccessJob(req, String(req.query.jobId)))) {
      throw new HttpException(404, 'not_found', 'Job not found');
    }
    const items = await EmailLog.find({ jobId: req.query.jobId }).sort({ createdAt: -1 }).limit(100);
    res.json({ success: true, data: items });
  })
);

/** Manually (re)send a customer email for a job */
router.post(
  '/send',
  requirePermission('jobs:update', 'jobs:update_own'),
  validate(
    z.object({
      jobId: z.string().regex(/^[a-f0-9]{24}$/i),
      event: z.enum(CUSTOMER_EMAIL_EVENTS),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const event = req.body.event as CustomerEmailEvent;
    if (!(await canAccessJob(req, req.body.jobId))) {
      throw new HttpException(404, 'not_found', 'Job not found');
    }
    if (event === 'payment_link') {
      throw new HttpException(400, 'use_payment_link', 'Use “Send payment link” to email a payment link');
    }
    const result = await sendCustomerEmail(event, req.body.jobId, {
      allowRepeat: true,
      triggeredBy: req.user.id,
    });
    res.json({ success: true, data: result });
  })
);

export default router;
