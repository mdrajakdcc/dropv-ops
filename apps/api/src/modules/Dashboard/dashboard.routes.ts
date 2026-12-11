import { Router, Request, Response } from 'express';
import { Lead } from '../Leads/lead.model';
import { Job } from '../Jobs/job.model';
import { jobVisibilityFilter } from '../Jobs/job.controller';
import { assigneeRoleFor, type JobStatus } from '@dropv-ops/shared';
import { Ticket } from '../Tickets/ticket.model';
import { PerformanceTarget, TARGET_ROLE_KEYS } from './target.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { hasPermission, requirePermission, requireRole } from '../../core/middlewares/requirePermission';
import { z } from 'zod';
import { validate } from '../../core/middlewares/validate';

const router = Router();
router.use(jwtBearerAuth());
router.use(requireRole('admin'));

function leadVisibilityFilter(req: Request) {
  if (hasPermission(req, 'leads:read', 'leads:assign', 'leads:approve')) return {};
  if (hasPermission(req, 'leads:read_own')) return { ownerId: req.user.id };
  return { _id: null };
}

function createdAtRange(from: Date | null, to: Date) {
  return from ? { $gte: from, $lte: to } : { $lte: to };
}

/** Order total incl. sales tax + shipping (falls back to amount on old rows) */
function jobTotal(j: { amount?: number; orderTotal?: number }) {
  return Number(j.orderTotal) || Number(j.amount) || 0;
}

/** Delivery address first, then the customer's own address */
function jobPlace(j: any): { city: string | null; state: string | null } {
  const d = j.deliveryAddress || {};
  const c = j.customerId || {};
  return { city: d.city || c.city || null, state: d.state || c.state || null };
}

function moneySplit(jobs: Array<{ amount?: number; orderTotal?: number; paymentStatus?: string; depositAmount?: number }>) {
  let revenue = 0;
  let amountReceived = 0;
  let amountPending = 0;
  for (const j of jobs) {
    const total = jobTotal(j);
    revenue += total;
    const status = j.paymentStatus || 'pending';
    if (status === 'paid') {
      amountReceived += total;
    } else if (status === 'partial') {
      const dep = Math.min(Math.max(Number(j.depositAmount) || 0, 0), total);
      amountReceived += dep;
      amountPending += total - dep;
    } else if (status === 'pending') {
      amountPending += total;
    }
  }
  return { revenue, amountReceived, amountPending };
}

function mapJobBrief(j: any) {
  const customer = j.customerId;
  return {
    id: j._id,
    jobNumber: j.jobNumber,
    status: j.status,
    paymentStatus: j.paymentStatus,
    deliveryStatus: j.deliveryStatus || null,
    amount: j.amount,
    orderTotal: jobTotal(j),
    deadline: (j.stageDeadlines as any)?.[j.status] || null,
    customer: customer
      ? {
          name: customer.name || null,
          ...jobPlace(j),
        }
      : null,
  };
}

router.get(
  '/summary',
  requirePermission('dashboard:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const overall =
      req.query.overall === '1' || req.query.overall === 'true' || req.query.from === '';
    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const from = overall
      ? null
      : req.query.from
        ? new Date(String(req.query.from))
        : new Date(Date.now() - 30 * 86400000);
    const uid = req.user.id;
    const atRange = createdAtRange(from, to);

    const leadMatch: Record<string, unknown> = {
      ...leadVisibilityFilter(req),
      createdAt: atRange,
    };
    const jobVis = jobVisibilityFilter(req);
    const jobPeriodMatch: Record<string, unknown> = {
      ...jobVis,
      createdAt: atRange,
    };
    if (req.query.salesOwnerId) {
      leadMatch.ownerId = req.query.salesOwnerId;
      jobPeriodMatch.salesOwnerId = req.query.salesOwnerId;
    }
    if (req.query.engineerId) jobPeriodMatch.engineerId = req.query.engineerId;

    const ticketPeriodMatch: Record<string, unknown> = {
      status: { $in: ['open', 'in_progress'] },
      createdAt: atRange,
    };

    const [
      leadsTotal,
      leadsWon,
      leadsLost,
      leadsOpen,
      periodJobs,
      activeJobsRaw,
      installsClosed,
      openTickets,
      ticketItems,
    ] = await Promise.all([
      Lead.countDocuments(leadMatch),
      Lead.countDocuments({ ...leadMatch, stage: 'confirmed' }),
      Lead.countDocuments({ ...leadMatch, stage: 'lost' }),
      Lead.countDocuments({
        ...leadVisibilityFilter(req),
        createdAt: atRange,
        stage: { $nin: ['confirmed', 'lost'] },
      }),
      Job.find(jobPeriodMatch).populate('customerId', 'name city state'),
      Job.find({ ...jobPeriodMatch, status: { $ne: 'completed' } })
        .populate('customerId', 'name city state')
        .sort({ updatedAt: -1 })
        .limit(200),
      Job.countDocuments({ ...jobPeriodMatch, status: 'completed' }),
      hasPermission(req, 'tickets:read', 'tickets:manage')
        ? Ticket.countDocuments(ticketPeriodMatch)
        : Promise.resolve(0),
      hasPermission(req, 'tickets:read', 'tickets:manage')
        ? Ticket.find(ticketPeriodMatch)
            .sort({ updatedAt: -1 })
            .limit(5)
            .select('title status source surveyScore createdAt')
        : Promise.resolve([]),
    ]);

    let filteredPeriod = periodJobs;
    let activeJobs = activeJobsRaw;
    if (req.query.city) {
      const city = String(req.query.city).toLowerCase();
      filteredPeriod = filteredPeriod.filter((j) => jobPlace(j).city?.toLowerCase() === city);
      activeJobs = activeJobs.filter((j) => jobPlace(j).city?.toLowerCase() === city);
    }
    if (req.query.state) {
      const st = String(req.query.state).toUpperCase();
      filteredPeriod = filteredPeriod.filter((j) => jobPlace(j).state === st);
      activeJobs = activeJobs.filter((j) => jobPlace(j).state === st);
    }

    const now = new Date();
    const delayed = activeJobs.filter((j) => {
      const deadline = (j.stageDeadlines as any)?.[j.status];
      return deadline && new Date(deadline) < now;
    });

    const { revenue, amountReceived, amountPending } = moneySplit(filteredPeriod);
    const surveyed = filteredPeriod.filter((j) => j.survey?.completed && j.survey.score != null);
    const csat =
      surveyed.length > 0
        ? surveyed.reduce((s, j) => s + (j.survey?.score || 0), 0) / surveyed.length
        : null;

    const pipelineMap: Record<string, number> = {};
    for (const j of activeJobs) {
      pipelineMap[j.status] = (pipelineMap[j.status] || 0) + 1;
    }
    const pipeline = Object.entries(pipelineMap)
      .map(([status, count]) => ({ status, count }))
      .sort((a, b) => b.count - a.count);

    const paymentBlockedJobs = activeJobs.filter((j) =>
      ['pending', 'partial', 'refunded'].includes(j.paymentStatus || 'pending')
    );

    const unassignedCount = activeJobs.filter(
      (j) => !j.engineerId && Boolean(assigneeRoleFor(j.status as JobStatus))
    ).length;

    // Box preparation queue (Mechanical → Hardware → Software)
    const prepOpen = activeJobs.filter((j) =>
      ['box_mechanical', 'box_hardware', 'box_software'].includes(j.status)
    );
    const boxPrepQueue = {
      box_mechanical: prepOpen.filter((j) => j.status === 'box_mechanical').length,
      box_hardware: prepOpen.filter((j) => j.status === 'box_hardware').length,
      box_software: prepOpen.filter((j) => j.status === 'box_software').length,
      items: prepOpen.slice(0, 8).map(mapJobBrief),
    };

    // Delivery queue
    const deliveryOpen = activeJobs.filter((j) =>
      ['box_ready', 'delivery_scheduled', 'out_for_delivery', 'delivered'].includes(j.status)
    );
    const deliveryQueue = {
      box_ready: deliveryOpen.filter((j) => j.status === 'box_ready').length,
      delivery_scheduled: deliveryOpen.filter((j) => j.status === 'delivery_scheduled').length,
      out_for_delivery: deliveryOpen.filter((j) => j.status === 'out_for_delivery').length,
      awaiting_signature: deliveryOpen.filter((j) => j.status === 'delivered').length,
      items: deliveryOpen.slice(0, 8).map(mapJobBrief),
    };

    const myAssigned = activeJobs.filter(
      (j) =>
        j.engineerId?.toString() === uid ||
        j.mechanicalAssigneeId?.toString() === uid ||
        j.hardwareAssigneeId?.toString() === uid ||
        j.softwareAssigneeId?.toString() === uid ||
        j.driverId?.toString() === uid
    );

    res.json({
      success: true,
      data: {
        period: { from: from ? from.toISOString() : null, to: to.toISOString() },
        leadConversion: {
          total: leadsTotal,
          won: leadsWon,
          lost: leadsLost,
          rate: leadsTotal ? leadsWon / leadsTotal : 0,
        },
        leadsOpen,
        installsClosed,
        activeJobs: activeJobs.length,
        revenue,
        amountReceived,
        amountPending,
        csat,
        delayedCount: delayed.length,
        delayedJobs: delayed.slice(0, 5).map(mapJobBrief),
        pipeline,
        paymentBlocked: {
          count: paymentBlockedJobs.length,
          items: paymentBlockedJobs.slice(0, 5).map(mapJobBrief),
        },
        unassignedCount,
        boxPrepQueue,
        deliveryQueue,
        myJobs: {
          count: myAssigned.length,
          items: myAssigned.slice(0, 8).map(mapJobBrief),
        },
        openTickets: {
          count: openTickets,
          items: (ticketItems as any[]).map((t) => ({
            id: t._id,
            title: t.title,
            status: t.status,
            source: t.source,
            surveyScore: t.surveyScore,
            createdAt: t.createdAt,
          })),
        },
      },
    });
  })
);

router.get(
  '/export/jobs.csv',
  requirePermission('dashboard:export', 'jobs:export'),
  asyncHandler(async (req: Request, res: Response) => {
    const jobs = await Job.find(jobVisibilityFilter(req))
      .populate('customerId')
      .populate('engineerId', 'name')
      .populate('salesOwnerId', 'name')
      .sort({ createdAt: -1 });

    const header = [
      'orderNumber',
      'status',
      'source',
      'customer',
      'city',
      'state',
      'zip',
      'subtotal',
      'salesTax',
      'total',
      'paymentStatus',
      'assignee',
      'salesOwner',
      'deviceSerial',
      'createdAt',
    ];
    const rows = jobs.map((j) => {
      const c = j.customerId as any;
      const place = jobPlace(j);
      return [
        j.jobNumber,
        j.status,
        (j as any).source || '',
        c?.name || '',
        place.city || '',
        place.state || '',
        (j as any).deliveryAddress?.zip || c?.zip || '',
        j.amount,
        (j as any).taxAmount ?? 0,
        jobTotal(j as any),
        j.paymentStatus,
        (j.engineerId as any)?.name || '',
        (j.salesOwnerId as any)?.name || '',
        j.deviceSerial || '',
        j.createdAt.toISOString(),
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',');
    });

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="orders.csv"');
    res.send([header.join(','), ...rows].join('\n'));
  })
);

router.get(
  '/targets',
  requirePermission('dashboard:read'),
  asyncHandler(async (_req: Request, res: Response) => {
    const items = await PerformanceTarget.find().populate('userId', 'name email');
    res.json({ success: true, data: items });
  })
);

router.post(
  '/targets',
  requirePermission('dashboard:manage', 'users:manage'),
  validate(
    z.object({
      userId: z.string(),
      roleKey: z.enum(TARGET_ROLE_KEYS),
      metric: z.enum(['leads_won', 'orders_completed', 'revenue']),
      period: z.string(),
      target: z.number(),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const item = await PerformanceTarget.findOneAndUpdate(
      {
        userId: req.body.userId,
        metric: req.body.metric,
        period: req.body.period,
      },
      req.body,
      { upsert: true, new: true }
    );
    res.status(201).json({ success: true, data: item });
  })
);

export default router;
