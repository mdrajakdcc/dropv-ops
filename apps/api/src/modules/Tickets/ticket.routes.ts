import { Router, Request, Response } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { TICKET_STATUSES } from '@dropv-ops/shared';
import { Ticket } from './ticket.model';
import { Job } from '../Jobs/job.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { hasPermission, requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { getManagedUserIds } from '../Users/user.hierarchy';
import { notifyUser } from '../Notifications/notification.service';

const objectId = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid id' });

function isAdmin(req: Request) {
  return (req.user?.roles || []).includes('admin');
}

function isTeamManager(req: Request) {
  return hasPermission(req, 'tickets:manage', 'jobs:approve');
}

async function assertCanAccessTicket(req: Request, ticket: InstanceType<typeof Ticket>) {
  if (isAdmin(req)) return;
  const me = req.user.id;
  const creator = ticket.createdBy?.toString();
  const assignee = ticket.assigneeId?.toString();
  if (creator === me || assignee === me) return;
  if (isTeamManager(req)) {
    const team = await getManagedUserIds(me);
    if ((creator && team.includes(creator)) || (assignee && team.includes(assignee))) return;
  }
  throw new HttpException(403, 'forbidden', 'Not allowed to update this ticket');
}

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/',
  requirePermission('tickets:read', 'tickets:manage'),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.status) filter.status = req.query.status;

    if (!isAdmin(req)) {
      if (isTeamManager(req)) {
        const team = await getManagedUserIds(req.user.id);
        filter.$or = [{ createdBy: { $in: team } }, { assigneeId: { $in: team } }];
      } else {
        filter.$or = [{ createdBy: req.user.id }, { assigneeId: req.user.id }];
      }
    }

    const items = await Ticket.find(filter)
      .populate('jobId', 'jobNumber status')
      .populate('customerId', 'name phone')
      .populate('assigneeId', 'name email')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });
    res.json({ success: true, data: items });
  })
);

router.post(
  '/',
  requirePermission('tickets:create', 'tickets:manage'),
  validate(
    z.object({
      title: z.string().min(1).max(200),
      description: z.string().max(5000).optional().default(''),
      jobId: objectId.nullable().optional(),
      customerId: objectId.nullable().optional(),
      assigneeId: objectId.nullable().optional(),
      status: z.enum(TICKET_STATUSES).optional(),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    let customerId = req.body.customerId ?? null;
    if (req.body.jobId) {
      const job = await Job.findById(req.body.jobId).select('customerId');
      if (!job) throw new HttpException(400, 'invalid_job', 'Job not found');
      if (!customerId) customerId = job.customerId;
    }
    const ticket = await Ticket.create({
      title: req.body.title,
      description: req.body.description ?? '',
      jobId: req.body.jobId ?? null,
      customerId,
      assigneeId: req.body.assigneeId ?? null,
      status: req.body.status ?? 'open',
      source: 'manual',
      createdBy: req.user.id,
    });

    if (ticket.assigneeId) {
      await notifyUser({
        userId: ticket.assigneeId.toString(),
        title: 'Ticket assigned to you',
        body: ticket.title,
        link: '/tickets',
        meta: { ticketId: ticket._id.toString() },
      });
    }

    const populated = await Ticket.findById(ticket._id)
      .populate('jobId', 'jobNumber status')
      .populate('customerId', 'name phone')
      .populate('assigneeId', 'name email')
      .populate('createdBy', 'name email');
    res.status(201).json({ success: true, data: populated });
  })
);

router.patch(
  '/:id',
  requirePermission('tickets:update', 'tickets:manage'),
  validate(
    z.object({
      status: z.enum(TICKET_STATUSES).optional(),
      assigneeId: z
        .string()
        .nullable()
        .optional()
        .refine((v) => v === null || v === undefined || mongoose.isValidObjectId(v), {
          message: 'Invalid assignee id',
        }),
      description: z.string().optional(),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const ticket = await Ticket.findById(req.params.id);
    if (!ticket) throw new HttpException(404, 'not_found', 'Ticket not found');
    await assertCanAccessTicket(req, ticket);

    const prevAssignee = ticket.assigneeId?.toString() || null;
    Object.assign(ticket, req.body);
    await ticket.save();

    const nextAssignee = ticket.assigneeId?.toString() || null;
    if (nextAssignee && nextAssignee !== prevAssignee) {
      await notifyUser({
        userId: nextAssignee,
        title: 'Ticket assigned to you',
        body: ticket.title,
        link: '/tickets',
        meta: { ticketId: ticket._id.toString() },
      });
    }

    const populated = await Ticket.findById(ticket._id)
      .populate('jobId', 'jobNumber status')
      .populate('customerId', 'name phone')
      .populate('assigneeId', 'name email')
      .populate('createdBy', 'name email');
    res.json({ success: true, data: populated });
  })
);

export default router;
