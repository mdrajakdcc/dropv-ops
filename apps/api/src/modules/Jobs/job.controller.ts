import { Request, Response } from 'express';
import { boxTypeCodeForProduct, requireActiveProduct } from '../Products/productLookup';
import mongoose from 'mongoose';
import { recomputeJobTotals, taxRateForState } from '../Tax/salesTax';
import type { JobStatus } from '@dropv-ops/shared';
import {
  BOX_PREP_STATUSES,
  JOB_STATUSES,
  SCHEDULE_CONFIRM_ROLE_KEYS,
  SEND_BACK_TARGETS,
  STAGE_ASSIGNEE_FIELD,
  STAGE_META,
  actionForMainStage,
  assigneeRoleFor,
  canAdvance,
  canSendBack,
  getNextStatus,
  handoffGenericAssign,
  handoffJobClosed,
  handoffSentBack,
  normalizeUsPhone,
  roleLabelForMainStage,
  timezoneForState,
} from '@dropv-ops/shared';
import { Job, Schedule, addJobParticipants, IJob } from './job.model';
import { Customer } from '../Customers/customer.model';
import { Checklist } from '../Checklists/checklist.model';
import { Ticket } from '../Tickets/ticket.model';
import { User } from '../Users/user.model';
import { Upload } from '../Uploads/upload.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { hasPermission } from '../../core/middlewares/requirePermission';
import {
  assertCanTransition,
  computeRequirements,
  createJobWithNumber,
  ensureChecklists,
  getFlowContext,
} from './job.rules';
import {
  handoffAfterPayment,
  handoffContextFromJob,
  moveJobToStage,
  notifyAdminsJobProgress,
  notifyCsrsAndAdmins,
} from './jobHandoff.service';
import { notifyHandoff } from '../Notifications/notification.service';
import { provisionDeviceBackend } from '../Integrations/deviceBackend.service';
import { sendJobPaymentLink, syncStripeCheckoutForJob } from '../Integrations/stripePayment.service';
import { DELIVERY_ACKNOWLEDGEMENT, sendCustomerEmail } from '../Email/email.service';

async function assertIsAssignablePerson(userId: string, requiredRole?: string | null): Promise<void> {
  if (!mongoose.isValidObjectId(userId)) {
    throw new HttpException(400, 'invalid_assignee', 'Invalid person id');
  }
  const user = await User.findOne({ _id: userId, deletedAt: null, isActive: true }).populate(
    'roleIds',
    'key'
  );
  if (!user) throw new HttpException(400, 'invalid_assignee', 'Person not found or inactive');
  const roleKeys = (user.roleIds || []).map((r: any) => r?.key).filter(Boolean);
  if (requiredRole && !roleKeys.includes(requiredRole) && !roleKeys.includes('admin')) {
    throw new HttpException(
      400,
      'invalid_assignee_role',
      `Assignee must have the ${requiredRole.replace(/_/g, ' ')} role`
    );
  }
}

/** Stages each pipeline role works on (their "pending" queue). */
const ROLE_STAGES: Record<string, JobStatus[]> = {
  sales_manager: ['order_received', 'order_confirmed'],
  csr: ['order_received', 'order_confirmed'],
  mechanical_technician: ['box_mechanical'],
  hardware_engineer: ['box_hardware'],
  software_engineer: ['box_software'],
  delivery_manager: ['box_ready', 'delivery_scheduled', 'out_for_delivery', 'delivered'],
  driver: ['delivery_scheduled', 'out_for_delivery'],
};

/** Roles whose queue is per-assignee (they only see jobs assigned to them or unassigned) */
const ASSIGNEE_ROLES = ['mechanical_technician', 'hardware_engineer', 'software_engineer', 'driver'];

function isAdmin(req: Request) {
  return (req.user.roles || []).includes('admin');
}

function canSeeAllJobs(req: Request) {
  return hasPermission(req, 'jobs:read', 'jobs:assign', 'jobs:update');
}

function touchedJobClauses(uid: string): Record<string, unknown>[] {
  return [
    { participantIds: uid },
    { engineerId: uid },
    { salesOwnerId: uid },
    { createdBy: uid },
    { mechanicalAssigneeId: uid },
    { hardwareAssigneeId: uid },
    { softwareAssigneeId: uid },
    { driverId: uid },
  ];
}

/** Jobs a user may see at all */
export function jobVisibilityFilter(req: Request): Record<string, unknown> {
  if (canSeeAllJobs(req)) return {};
  const uid = req.user.id;
  const roles = req.user.roles || [];
  const or: Record<string, unknown>[] = touchedJobClauses(uid);
  for (const role of roles) {
    if (!ASSIGNEE_ROLES.includes(role) || role === 'driver') continue;
    // Unclaimed jobs waiting in this role's stage
    or.push({ status: { $in: ROLE_STAGES[role] || [] }, engineerId: null });
  }
  return { $or: or };
}

/** True when the user may see this job (all-jobs readers, or a participant / unclaimed in their stage) */
export async function canAccessJob(req: Request, jobId: string): Promise<boolean> {
  return Boolean(await Job.exists({ $and: [{ _id: jobId }, jobVisibilityFilter(req)] }));
}

/** The user's current work queue (pending) */
function pendingQueueFilter(req: Request): Record<string, unknown> | null {
  const roles = req.user.roles || [];
  if (roles.includes('admin')) return { status: { $ne: 'completed' } };
  const uid = req.user.id;
  const or: Record<string, unknown>[] = [];
  for (const role of roles) {
    const stages = ROLE_STAGES[role];
    if (!stages) continue;
    if (role === 'driver') {
      // Drivers are attached via driverId once a slot is confirmed (stage owner is the delivery manager)
      or.push({ status: { $in: stages }, $or: [{ driverId: uid }, { engineerId: uid }] });
    } else if (ASSIGNEE_ROLES.includes(role)) {
      or.push({ status: { $in: stages }, $or: [{ engineerId: uid }, { engineerId: null }] });
    } else {
      or.push({ status: { $in: stages } });
    }
  }
  if (!or.length) return { status: { $ne: 'completed' } };
  return { $or: or };
}

function scopeFilter(req: Request, scope: string): Record<string, unknown> | null {
  switch (scope) {
    case 'pending':
    case 'mine':
      return pendingQueueFilter(req);
    case 'queue':
    case 'open':
      return {
        engineerId: null,
        status: { $in: JOB_STATUSES.filter((s) => assigneeRoleFor(s)) },
      };
    case 'closed':
    case 'completed':
      return { status: 'completed' };
    case 'passed': {
      const uid = req.user.id;
      return {
        status: { $ne: 'completed' },
        engineerId: { $ne: uid },
        $or: touchedJobClauses(uid).filter((c) => !('engineerId' in c)),
      };
    }
    default:
      return null;
  }
}

function andFilters(...parts: Array<Record<string, unknown> | null | undefined>) {
  const list = parts.filter((p): p is Record<string, unknown> => Boolean(p && Object.keys(p).length));
  if (!list.length) return {};
  if (list.length === 1) return list[0];
  return { $and: list };
}

const LIST_POPULATE = [
  ['customerId', ''],
  ['engineerId', 'name email phone'],
  ['salesOwnerId', 'name email'],
  ['mechanicalAssigneeId', 'name email'],
  ['hardwareAssigneeId', 'name email'],
  ['softwareAssigneeId', 'name email'],
  ['driverId', 'name email phone'],
] as const;

function populateJob<T extends { populate: (...args: any[]) => T }>(q: T): T {
  let query = q;
  for (const [path, select] of LIST_POPULATE) {
    query = select ? query.populate(path, select) : query.populate(path);
  }
  return query;
}

/** Side effects of entering a stage (delivery bookkeeping) */
function applyStageSideEffects(job: IJob, toStatus: JobStatus, actorId: string | null) {
  const push = (status: IJob['deliveryStatus'], note?: string) => {
    job.deliveryStatus = status;
    job.deliveryHistory = [
      ...(job.deliveryHistory || []),
      { status, at: new Date(), note, byUserId: (actorId as any) || null },
    ];
  };
  if (toStatus === 'out_for_delivery' && job.deliveryStatus !== 'in_transit') push('dispatched');
  if (toStatus === 'delivered') {
    push('delivered');
    job.deliveredAt = new Date();
    job.signatureRequestedAt = new Date();
  }
}

class JobController {
  async list(req: Request, res: Response) {
    const scope = String(req.query.scope || '').trim().toLowerCase() || 'all';
    const extras: Record<string, unknown> = {};
    if (req.query.status) extras.status = req.query.status;
    if (req.query.engineerId) extras.engineerId = req.query.engineerId;
    if (req.query.source) extras.source = req.query.source;
    if (req.query.state) extras['deliveryAddress.state'] = String(req.query.state).toUpperCase();

    const filter = andFilters(jobVisibilityFilter(req), scopeFilter(req, scope), extras);
    const items = await populateJob(Job.find(filter)).sort({ updatedAt: -1 }).limit(1000);
    res.json({ success: true, data: items });
  }

  /** Manual order entry (phone / showroom / email orders) */
  async create(req: Request, res: Response) {
    const body = req.body;
    const phone = normalizeUsPhone(body.customer.phone);
    if (!phone) throw new HttpException(400, 'invalid_phone', 'Enter a valid US phone number');
    const email = String(body.customer.email || '').trim().toLowerCase();

    let customer =
      (email && (await Customer.findOne({ email }))) || (await Customer.findOne({ phone }));
    const addr = body.deliveryAddress;
    const tz = timezoneForState(addr.state);
    const customerFields = {
      name: body.customer.name,
      email: email || undefined,
      phone,
      companyName: body.customer.companyName || undefined,
      type: body.customer.companyName ? 'company' : 'individual',
      addressLine: addr.line1,
      addressLine2: addr.line2 || undefined,
      city: addr.city,
      state: addr.state,
      zip: addr.zip,
      country: 'US',
      timezone: tz,
    };
    if (customer) {
      Object.assign(customer, customerFields);
      await customer.save();
    } else {
      customer = await Customer.create({ ...customerFields, createdBy: req.user.id });
    }

    const product = await requireActiveProduct(body.productSlug);

    const job = await createJobWithNumber({
      customerId: customer._id,
      status: 'order_received',
      source: 'manual',
      boxTypeCode: boxTypeCodeForProduct(product),
      productSlug: product.slug,
      boxColorRal: body.boxColorRal,
      doorColorRal: body.doorColorRal || body.boxColorRal,
      paintType: body.paintType || 'matt',
      amount: body.amount,
      orderSubtotal: body.amount,
      shipmentFee: body.shipmentFee || 0,
      taxRate: body.taxRate ?? (await taxRateForState(addr.state)),
      paymentType: body.paymentType,
      paymentStatus: body.paymentStatus || 'pending',
      depositAmount: body.depositAmount,
      currency: 'usd',
      deliveryAddress: { ...addr, country: 'US' },
      timezone: tz,
      salesOwnerId: req.user.id,
      createdBy: req.user.id,
      participantIds: [req.user.id],
    });
    recomputeJobTotals(job);
    if (body.notes) (job as any).notes = body.notes;
    await job.save();
    await ensureChecklists(job._id.toString());

    await sendCustomerEmail('order_received', job, { triggeredBy: req.user.id });
    const ctx = await handoffContextFromJob(job);
    await notifyAdminsJobProgress(ctx, 'Order Received', `/jobs/${job._id}`, [req.user.id], 'Manual order');

    await writeAudit({
      req,
      action: 'create',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: job.toObject() as any,
    });
    res.status(201).json({ success: true, data: job });
  }

  async getById(req: Request, res: Response) {
    const job = await populateJob(Job.findById(req.params.id)).populate('leadId');
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    await ensureChecklists(job._id.toString());
    const [schedule, checklists] = await Promise.all([
      Schedule.findOne({ jobId: job._id }).populate('driverId', 'name phone'),
      Checklist.find({ jobId: job._id })
        .populate('items.doneBy', 'name email')
        .populate('completedBy', 'name email'),
    ]);
    res.json({
      success: true,
      data: { job, schedule, checklists, pendingRequests: [] },
    });
  }

  async invoice(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (!job.invoiceNumber && !job.invoiceSentAt) {
      throw new HttpException(404, 'invoice_not_found', 'Invoice is not available for this job');
    }
    const { invoiceFromJobId, renderWebsiteInvoicePdf } = await import(
      '../Website/website.invoice.service'
    );
    const invoice = await invoiceFromJobId(job._id.toString(), req);
    if (String(req.query?.format || '').toLowerCase() === 'pdf') {
      const pdf = await renderWebsiteInvoicePdf(invoice);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="Invoice-${invoice.invoiceNumber}.pdf"`);
      res.send(pdf);
      return;
    }
    res.json({
      success: true,
      data: {
        invoiceNumber: invoice.invoiceNumber,
        invoiceUrl: invoice.invoiceUrl || null,
        invoiceSentAt: job.invoiceSentAt || null,
        paid: invoice.paid,
        paymentStatus: invoice.paymentStatus,
        currency: invoice.currency,
        subtotal: invoice.subtotal,
        amountPaid: invoice.amountPaid,
        total: invoice.total,
        items: invoice.items,
        customer: invoice.customer,
      },
    });
  }

  async readiness(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const ctx = await getFlowContext(job);
    const nextStatus = getNextStatus(job.status, ctx);
    await ensureChecklists(job._id.toString());
    const requirements = nextStatus ? await computeRequirements(job, nextStatus, ctx) : [];
    const requiredAssigneeRole = nextStatus ? assigneeRoleFor(nextStatus) : null;
    res.json({
      success: true,
      data: {
        currentStatus: job.status,
        nextStatus,
        path: [...JOB_STATUSES],
        skippedStages: [],
        stageOwner: nextStatus ? STAGE_META[nextStatus].owner : null,
        requiresAssignee: Boolean(requiredAssigneeRole),
        requiredAssigneeRole,
        sendBackTargets: SEND_BACK_TARGETS[job.status] || [],
        requirements,
      },
    });
  }

  async myActions(req: Request, res: Response) {
    const filter = andFilters(jobVisibilityFilter(req), pendingQueueFilter(req));
    const jobs = await Job.find(filter)
      .populate('customerId', 'name city state')
      .sort({ updatedAt: -1 })
      .limit(20);
    const roles = req.user.roles || [];
    const uid = req.user.id;

    const myJobs = await Promise.all(
      jobs.map(async (job) => {
        const ctx = await getFlowContext(job);
        const nextStatus = getNextStatus(job.status, ctx);
        let nextAction: Record<string, unknown> = { type: 'none' };
        if (nextStatus) {
          const allowed = canAdvance(roles, job.status, nextStatus, {
            userId: uid,
            assigneeId: job.engineerId?.toString() || null,
          });
          if (allowed) {
            const requirements = await computeRequirements(job, nextStatus, ctx);
            const unmet = requirements.find((r) => !r.met && r.key !== 'assignee');
            nextAction = unmet
              ? { type: 'requirement', requirement: unmet }
              : { type: 'ready', nextStatus };
          } else if (!job.engineerId && assigneeRoleFor(job.status)) {
            nextAction = { type: 'claim' };
          } else {
            nextAction = { type: 'waiting' };
          }
        }
        return {
          _id: job._id,
          jobNumber: job.jobNumber,
          status: job.status,
          deliveryStatus: job.deliveryStatus,
          deliveryAddress: job.deliveryAddress,
          customer: job.customerId,
          nextStatus,
          nextAction,
        };
      })
    );

    let paymentBlocked: unknown[] = [];
    if (hasPermission(req, 'jobs:update', 'jobs:update_own')) {
      paymentBlocked = await Job.find(
        andFilters(jobVisibilityFilter(req), {
          status: { $ne: 'completed' },
          paymentStatus: { $in: ['pending', 'partial', 'refunded'] },
        })
      )
        .populate('customerId', 'name city state')
        .sort({ updatedAt: -1 })
        .limit(10);
    }

    res.json({ success: true, data: { approvals: [], myJobs, paymentBlocked } });
  }

  async update(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const before = job.toObject();

    if (req.body.expectedDeliveryAt !== undefined) {
      job.expectedDeliveryAt = req.body.expectedDeliveryAt ? new Date(req.body.expectedDeliveryAt) : undefined;
      delete req.body.expectedDeliveryAt;
    }
    if (req.body.deliveryAddress) {
      job.deliveryAddress = { ...req.body.deliveryAddress, country: 'US' };
      if (!req.body.timezone) job.timezone = timezoneForState(req.body.deliveryAddress.state);
      delete req.body.deliveryAddress;
    }
    const paymentChanged =
      req.body.paymentStatus !== undefined && req.body.paymentStatus !== job.paymentStatus;
    Object.assign(job, req.body);
    if (
      req.body.taxRate !== undefined ||
      req.body.amount !== undefined ||
      req.body.shipmentFee !== undefined
    ) {
      if (req.body.amount !== undefined && !(job.orderItems || []).length) {
        job.orderSubtotal = req.body.amount;
      }
      recomputeJobTotals(job);
    }
    await job.save();
    if (paymentChanged) await handoffAfterPayment(job);

    await writeAudit({
      req,
      action: 'update',
      resource: 'jobs',
      resourceId: job._id.toString(),
      before: before as any,
      after: job.toObject() as any,
    });
    res.json({ success: true, data: job });
  }

  async advanceStatus(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const toStatus = req.body.toStatus as JobStatus;
    const engineerId = (req.body.engineerId as string | null | undefined) || null;

    if (toStatus === job.status) throw new HttpException(400, 'same_status', 'Already on this status');
    if (toStatus === 'completed' && !isAdmin(req)) {
      throw new HttpException(
        400,
        'signature_completes',
        'Orders complete automatically when the customer signs the delivery acknowledgement'
      );
    }
    if (
      !canAdvance(req.user.roles || [], job.status, toStatus, {
        userId: req.user.id,
        assigneeId: job.engineerId?.toString() || null,
      })
    ) {
      throw new HttpException(403, 'cannot_advance', 'You are not allowed to move this job to that stage');
    }
    await assertCanTransition(job, toStatus, { allowAnyTarget: isAdmin(req) });

    const requiredRole = assigneeRoleFor(toStatus);
    if (engineerId) await assertIsAssignablePerson(engineerId, requiredRole);
    // Driver: fall back to the driver on the delivery schedule
    let assigneeId = engineerId;
    if (!assigneeId && toStatus === 'out_for_delivery') {
      const schedule = await Schedule.findOne({ jobId: job._id }).select('driverId');
      assigneeId = schedule?.driverId?.toString() || job.driverId?.toString() || null;
    }

    const before = job.status;
    applyStageSideEffects(job, toStatus, req.user.id);
    const result = await moveJobToStage(job, toStatus, { assigneeId, actorId: req.user.id });

    const ctx = await handoffContextFromJob(job);
    const link = `/jobs/${job._id}`;
    if (toStatus === 'box_ready' || toStatus === 'delivered' || toStatus === 'order_confirmed') {
      await notifyAdminsJobProgress(ctx, STAGE_META[toStatus].label, link, [req.user.id], STAGE_META[before].label);
    }

    await writeAudit({
      req,
      action: 'status_advance',
      resource: 'jobs',
      resourceId: job._id.toString(),
      before: { status: before },
      after: { status: job.status, engineerId: result.assigneeId },
    });
    res.json({ success: true, data: job, meta: { noFreeAssignee: result.noFreeAssignee } });
  }

  /** QA failure (box prep) or failed/rescheduled delivery → move the job back */
  async sendBack(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const toStatus = req.body.toStatus as JobStatus;
    const reason = String(req.body.reason).trim();
    if (
      !canSendBack(req.user.roles || [], job.status, toStatus, {
        userId: req.user.id,
        assigneeId: job.engineerId?.toString() || null,
      })
    ) {
      throw new HttpException(403, 'cannot_send_back', 'You cannot send this job back to that stage');
    }

    const fromStatus = job.status;
    const previous = job.engineerId?.toString() || null;
    job.sendBackHistory = [
      ...(job.sendBackHistory || []),
      { fromStatus, toStatus, reason, at: new Date(), byUserId: req.user.id as any },
    ];

    if ((BOX_PREP_STATUSES as JobStatus[]).includes(toStatus)) {
      // Back to the person who did that step
      const field = STAGE_ASSIGNEE_FIELD[toStatus];
      const back = field ? (job as any)[field] : null;
      job.status = toStatus;
      job.engineerId = back || null;
      // The step must be re-verified: reopen every item so the checklist UI matches the rule
      const type = toStatus.replace('box_', '');
      await Checklist.updateOne(
        { jobId: job._id, type },
        {
          $set: { completed: false, completedAt: null, completedBy: null, 'items.$[].done': false },
          $unset: { 'items.$[].doneAt': '', 'items.$[].doneBy': '' },
        }
      );
    } else {
      // Delivery failed / rescheduled → Box Ready, new slot needed
      const failed = fromStatus === 'out_for_delivery';
      job.status = 'box_ready';
      job.engineerId = null;
      job.scheduleConfirmedAt = undefined;
      job.scheduleConfirmedBy = undefined;
      job.proposedSlots = [];
      job.deliveryStatus = failed ? 'failed_attempt' : 'rescheduled';
      job.deliveryHistory = [
        ...(job.deliveryHistory || []),
        { status: job.deliveryStatus, at: new Date(), note: reason, byUserId: req.user.id as any },
      ];
      await Schedule.deleteOne({ jobId: job._id });
    }
    addJobParticipants(job, previous, req.user.id);
    await job.save();

    const ctx = await handoffContextFromJob(job);
    const link = `/jobs/${job._id}`;
    const msg = handoffSentBack({ ...ctx, fromStatus, toStatus: job.status, reason });
    if (job.engineerId) await notifyHandoff(job.engineerId.toString(), msg, link);
    await notifyAdminsJobProgress(ctx, `Sent back to ${STAGE_META[job.status].label}`, link, [req.user.id], STAGE_META[fromStatus].label, reason);
    if (job.status === 'box_ready') {
      await sendCustomerEmail('delivery_failed', job, { reason, triggeredBy: req.user.id });
    }

    await writeAudit({
      req,
      action: 'status_send_back',
      resource: 'jobs',
      resourceId: job._id.toString(),
      before: { status: fromStatus },
      after: { status: job.status, reason },
    });
    res.json({ success: true, data: job });
  }

  async requestStatusChange(_req: Request, res: Response) {
    res.status(410).json({
      success: false,
      error: { code: 'approvals_removed', message: 'Use POST /jobs/:id/advance instead.' },
    });
  }

  async listApprovals(_req: Request, res: Response) {
    res.status(410).json({
      success: false,
      error: { code: 'approvals_removed', message: 'Approvals are removed. Jobs advance directly.' },
    });
  }

  async decideStatus(_req: Request, res: Response) {
    res.status(410).json({
      success: false,
      error: { code: 'approvals_removed', message: 'Use POST /jobs/:id/advance instead.' },
    });
  }

  /** Reassign the current stage owner */
  async assign(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const role = assigneeRoleFor(job.status);

    if (req.body.engineerId !== undefined) {
      if (req.body.engineerId) {
        await assertIsAssignablePerson(req.body.engineerId, role);
        job.engineerId = req.body.engineerId;
        const field = STAGE_ASSIGNEE_FIELD[job.status];
        if (field) (job as any)[field] = req.body.engineerId;
      } else {
        job.engineerId = null;
      }
    }
    addJobParticipants(job, job.engineerId, req.user.id);
    await job.save();

    if (job.engineerId) {
      const ctx = await handoffContextFromJob(job);
      const msg = handoffGenericAssign({
        ...ctx,
        role: roleLabelForMainStage(job.status),
        nextAction: actionForMainStage(job.status),
        completed: 'You were assigned',
      });
      await notifyHandoff(job.engineerId.toString(), msg, `/jobs/${job._id}`);
    }
    await writeAudit({
      req,
      action: 'assign',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { engineerId: job.engineerId },
    });
    res.json({ success: true, data: job });
  }

  /** Take an unassigned job in your own stage */
  async claim(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (job.engineerId) throw new HttpException(400, 'already_assigned', 'Job is already assigned');
    const role = assigneeRoleFor(job.status);
    if (!role) throw new HttpException(400, 'not_claimable', 'This stage has no assignee');
    if (!(req.user.roles || []).includes(role) && !isAdmin(req)) {
      throw new HttpException(403, 'forbidden', `Only a ${role.replace(/_/g, ' ')} can claim this job`);
    }
    job.engineerId = req.user.id as any;
    const field = STAGE_ASSIGNEE_FIELD[job.status];
    if (field) (job as any)[field] = req.user.id;
    addJobParticipants(job, req.user.id);
    await job.save();
    await writeAudit({
      req,
      action: 'claim',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { engineerId: job.engineerId },
    });
    res.json({ success: true, data: job });
  }

  // ── Delivery scheduling ──────────────────────────────────────────────

  /** Staff proposes delivery windows → customer picks one from the email link */
  async proposeSlots(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (job.status !== 'box_ready') {
      throw new HttpException(400, 'wrong_stage', 'Delivery times can be proposed once the box is ready');
    }
    if (!hasScheduleRole(req)) {
      throw new HttpException(403, 'forbidden', 'Only delivery / sales staff can propose delivery times');
    }
    const slots = (req.body.slots as { startAt: string; endAt: string }[])
      .map((s) => ({ startAt: new Date(s.startAt), endAt: new Date(s.endAt) }))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    if (slots.some((s) => s.startAt.getTime() < Date.now())) {
      throw new HttpException(400, 'slot_in_past', 'Delivery times must be in the future');
    }
    job.proposedSlots = slots;
    job.slotsProposedAt = new Date();
    job.slotChangeRequest = undefined;
    if (req.body.timezone) job.timezone = req.body.timezone;
    await job.save();

    const email = await sendCustomerEmail('box_ready_pick_time', job, { triggeredBy: req.user.id });
    await writeAudit({
      req,
      action: 'delivery_slots_proposed',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { slots, email: email.status },
    });
    res.json({ success: true, data: { job, email } });
  }

  /** Staff confirms the delivery window on the customer's behalf */
  async confirmSchedule(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (job.status !== 'box_ready' && job.status !== 'delivery_scheduled') {
      throw new HttpException(400, 'wrong_stage', 'Delivery can be scheduled once the box is ready');
    }
    if (!hasScheduleRole(req)) {
      throw new HttpException(403, 'forbidden', 'Only delivery / sales staff can confirm delivery times');
    }
    const driverId = (req.body.driverId as string | null | undefined) || null;
    if (driverId) await assertIsAssignablePerson(driverId, 'driver');

    await confirmDeliverySlot(job, {
      startAt: new Date(req.body.startAt),
      endAt: new Date(req.body.endAt),
      confirmedBy: 'staff',
      driverId,
      notes: req.body.notes,
      actorId: req.user.id,
    });
    await writeAudit({
      req,
      action: 'delivery_confirmed',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { startAt: req.body.startAt, endAt: req.body.endAt, by: 'staff' },
    });
    res.json({ success: true, data: job });
  }

  /** Record a delivery sub-status (dispatched / in transit / delivered / failed) */
  async deliveryUpdate(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const status = req.body.deliveryStatus as IJob['deliveryStatus'];
    const note = req.body.note as string | undefined;
    const roles = req.user.roles || [];
    const isDriver = roles.includes('driver') && job.engineerId?.toString() === req.user.id;
    if (!isAdmin(req) && !roles.includes('delivery_manager') && !isDriver) {
      throw new HttpException(403, 'forbidden', 'Only the delivery team can update delivery status');
    }
    if (req.body.carrier !== undefined) job.carrier = req.body.carrier;
    if (req.body.trackingNumber !== undefined) job.trackingNumber = req.body.trackingNumber;

    if (status === 'failed_attempt' || status === 'rescheduled') {
      throw new HttpException(400, 'use_send_back', 'Use “Failed / reschedule” so a new time can be agreed');
    }
    if (status === 'delivered') {
      throw new HttpException(400, 'use_advance', 'Use “Mark delivered” (requires proof-of-delivery photo)');
    }
    if (!['delivery_scheduled', 'out_for_delivery'].includes(job.status)) {
      throw new HttpException(400, 'wrong_stage', 'Delivery status can be updated once delivery is scheduled');
    }
    job.deliveryStatus = status;
    job.deliveryHistory = [
      ...(job.deliveryHistory || []),
      { status, at: new Date(), note, byUserId: req.user.id as any },
    ];
    await job.save();
    res.json({ success: true, data: job });
  }

  /** Re-send the signature request email (new link) */
  async resendSignature(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (job.status !== 'delivered') {
      throw new HttpException(400, 'wrong_stage', 'Signature can be requested after delivery');
    }
    job.signatureRequestedAt = new Date();
    await job.save();
    const email = await sendCustomerEmail('delivered_sign', job, {
      allowRepeat: true,
      triggeredBy: req.user.id,
    });
    res.json({ success: true, data: { email } });
  }

  /** Acknowledgement text shown when staff capture the signature in person */
  async signatureTerms(_req: Request, res: Response) {
    res.json({ success: true, data: { acknowledgement: DELIVERY_ACKNOWLEDGEMENT } });
  }

  /** Customer signs in person on a staff device (admin portal) — same effect as the emailed link */
  async signInPerson(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (job.status !== 'delivered' || job.legalAcceptance?.accepted) {
      throw new HttpException(409, 'not_signable', 'This order has already been signed or is not delivered yet');
    }
    await completeWithSignature(job, {
      signedByName: req.body.signedByName,
      signatureDataUrl: req.body.signatureDataUrl,
      ip: req.ip,
      userAgent: req.get('user-agent') || '',
    });
    await writeAudit({
      req,
      action: 'customer_signature',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { signedByName: req.body.signedByName, via: 'admin_portal' },
    } as any);
    res.json({ success: true, data: { completed: true } });
  }

  async submitSurvey(req: Request, res: Response) {
    const job = await Job.findById(req.params.id);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const threshold = parseInt(process.env.SURVEY_LOW_SCORE_THRESHOLD || '3', 10);
    job.survey = {
      ...(job.survey || { completed: false }),
      completed: true,
      score: req.body.score,
      externalId: req.body.externalId,
      responses: req.body.responses,
      completedAt: new Date(),
      formUrl: job.survey?.formUrl || process.env.SURVEY_FORM_URL,
    };
    await job.save();
    if (req.body.score <= threshold) {
      await Ticket.create({
        jobId: job._id,
        customerId: job.customerId,
        title: `Low CSAT for ${job.jobNumber}`,
        description: `Survey score ${req.body.score}/5`,
        source: 'survey_low_score',
        surveyScore: req.body.score,
        status: 'open',
        createdBy: req.user.id,
      });
    }
    res.json({ success: true, data: { survey: job.survey } });
  }

  async provision(req: Request, res: Response) {
    const job = await Job.findById(req.params.id).populate('customerId');
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    if (!job.deviceSerial) throw new HttpException(400, 'device_required', 'Device serial required');
    const result = await provisionDeviceBackend(job);
    job.deviceBackendBoxId = result.boxId;
    job.deviceBackendAddressId = result.addressId;
    if (result.userId) {
      await Customer.findByIdAndUpdate(job.customerId, { deviceBackendUserId: result.userId });
    }
    job.provisionedAt = new Date();
    await job.save();
    await writeAudit({
      req,
      action: 'provision',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: result as any,
    });
    res.json({ success: true, data: result });
  }

  /** Stripe Checkout link emailed to the customer for unpaid jobs */
  async sendPaymentLink(req: Request, res: Response) {
    const result = await sendJobPaymentLink(req.params.id, { req, forceNew: req.body?.forceNew === true });
    res.json({
      success: true,
      data: {
        jobId: result.job._id,
        jobNumber: result.job.jobNumber,
        url: result.url,
        emailed: result.emailed,
        to: result.to,
        paymentStatus: result.job.paymentStatus,
        stripePaymentLinkSentAt: result.job.stripePaymentLinkSentAt,
        amount: result.amount,
      },
    });
  }

  async syncStripePayment(req: Request, res: Response) {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : undefined;
    const result = await syncStripeCheckoutForJob(req.params.id, sessionId);
    res.json({
      success: true,
      data: {
        updated: result.updated,
        jobId: result.job._id,
        jobNumber: result.job.jobNumber,
        paymentStatus: result.paymentStatus,
        status: result.job.status,
      },
    });
  }

  /** Photos on file per kind (box prep + proof of delivery) */
  async photoSummary(req: Request, res: Response) {
    const rows = await Upload.aggregate<{ _id: string; count: number }>([
      { $match: { jobId: new mongoose.Types.ObjectId(req.params.id), status: 'completed' } },
      { $group: { _id: '$kind', count: { $sum: 1 } } },
    ]);
    res.json({ success: true, data: Object.fromEntries(rows.map((r) => [r._id, r.count])) });
  }
}

function hasScheduleRole(req: Request) {
  const roles = req.user.roles || [];
  return roles.some((r) => (SCHEDULE_CONFIRM_ROLE_KEYS as readonly string[]).includes(r));
}

/**
 * Lock in a delivery window (customer pick or staff confirmation) and move the
 * job to Delivery Scheduled — or update the window if it is already scheduled.
 */
export async function confirmDeliverySlot(
  job: IJob,
  opts: {
    startAt: Date;
    endAt: Date;
    confirmedBy: 'customer' | 'staff';
    driverId?: string | null;
    notes?: string;
    actorId?: string | null;
  }
) {
  await Schedule.findOneAndUpdate(
    { jobId: job._id },
    {
      $set: {
        startAt: opts.startAt,
        endAt: opts.endAt,
        confirmedBy: opts.confirmedBy,
        ...(opts.driverId !== undefined ? { driverId: opts.driverId || null } : {}),
        ...(opts.notes !== undefined ? { notes: opts.notes } : {}),
        ...(opts.actorId ? { createdBy: opts.actorId } : {}),
      },
    },
    { upsert: true, new: true }
  );
  job.scheduleConfirmedBy = opts.confirmedBy;
  job.scheduleConfirmedAt = new Date();
  job.expectedDeliveryAt = opts.startAt;
  job.slotChangeRequest = undefined;
  if (opts.driverId) job.driverId = opts.driverId as any;
  if (job.deliveryStatus !== 'pending') {
    job.deliveryStatus = 'pending';
  }

  if (job.status === 'box_ready') {
    await assertCanTransition(job, 'delivery_scheduled');
    await moveJobToStage(job, 'delivery_scheduled', { actorId: opts.actorId || null });
    const ctx = await handoffContextFromJob(job);
    await notifyAdminsJobProgress(
      ctx,
      'Delivery Scheduled',
      `/jobs/${job._id}`,
      [opts.actorId],
      `Confirmed by ${opts.confirmedBy}`
    );
  } else {
    await job.save();
    // Window changed on an already-scheduled job → send the updated confirmation
    await sendCustomerEmail('delivery_scheduled', job, { triggeredBy: opts.actorId || null });
  }
}

/** Customer signed (public link) → store signature, complete the order */
export async function completeWithSignature(
  job: IJob,
  opts: { signedByName: string; signatureDataUrl: string; ip?: string; userAgent?: string }
) {
  job.legalAcceptance = {
    accepted: true,
    signatureDataUrl: opts.signatureDataUrl,
    signedByName: opts.signedByName,
    signedAt: new Date(),
    ip: opts.ip,
    userAgent: opts.userAgent,
  };
  job.customerSignatureDataUrl = opts.signatureDataUrl;
  await assertCanTransition(job, 'completed');
  await moveJobToStage(job, 'completed');
  const ctx = await handoffContextFromJob(job);
  const link = `/jobs/${job._id}`;
  if (job.salesOwnerId) await notifyHandoff(job.salesOwnerId.toString(), handoffJobClosed(ctx), link);
  await notifyAdminsJobProgress(ctx, 'Completed', link, [job.salesOwnerId?.toString()], 'Customer signed');
}

/** New website order → notify sales desk (used by the website order service). */
export async function notifyNewWebsiteOrder(job: IJob, title: string, body: string) {
  await notifyCsrsAndAdmins({ title, body, link: `/jobs/${job._id}` });
}

export const jobController = new JobController();
