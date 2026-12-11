import { Router, Request, Response } from 'express';
import { confirmDeliverySlot } from '../Jobs/job.controller';
import { z } from 'zod';
import { Schedule, Job } from '../Jobs/job.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { hasPermission, requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { assertCanTransition } from '../Jobs/job.rules';

const router = Router();
router.use(jwtBearerAuth());

const upsertSchema = z.object({
  jobId: z.string(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  notes: z.string().optional(),
});

function canSeeAllSchedules(req: Request) {
  return hasPermission(req, 'schedules:read', 'schedules:manage', 'schedules:assign');
}

/** For read_own roles, only schedules on jobs assigned to the current user */
async function ownJobIds(req: Request): Promise<string[] | null> {
  if (canSeeAllSchedules(req)) return null;
  const jobs = await Job.find({
    $or: [
      { engineerId: req.user.id },
      { labourIds: req.user.id },
      { fieldEngineerId: req.user.id },
      { softwareAssigneeId: req.user.id },
      { softwareAssemblyAssigneeId: req.user.id },
    ],
  })
    .select('_id')
    .lean();
  return jobs.map((j) => j._id.toString());
}

router.get(
  '/',
  requirePermission('schedules:read', 'schedules:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = {};
    if (req.query.from || req.query.to) {
      filter.startAt = {};
      if (req.query.from) (filter.startAt as any).$gte = new Date(String(req.query.from));
      if (req.query.to) (filter.startAt as any).$lte = new Date(String(req.query.to));
    }

    const ownIds = await ownJobIds(req);
    if (ownIds) {
      filter.jobId = { $in: ownIds };
    } else if (req.query.engineerId) {
      const engineerJobs = await Job.find({ engineerId: String(req.query.engineerId) })
        .select('_id')
        .lean();
      filter.jobId = { $in: engineerJobs.map((j) => j._id) };
    }

    const items = await Schedule.find(filter)
      .populate({
        path: 'jobId',
        populate: [
          { path: 'customerId', select: 'name phone addressLine addressLine2 city state zip mapsPin' },
          { path: 'engineerId', select: 'name phone' },
        ],
      })
      .sort({ startAt: 1 });
    res.json({ success: true, data: items });
  })
);

router.get(
  '/day-map',
  requirePermission('schedules:read', 'schedules:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    const day = req.query.date ? new Date(String(req.query.date)) : new Date();
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    const end = new Date(day);
    end.setHours(23, 59, 59, 999);

    const filter: Record<string, unknown> = { startAt: { $gte: start, $lte: end } };
    const ownIds = await ownJobIds(req);
    if (ownIds) {
      filter.jobId = { $in: ownIds };
    } else if (req.query.engineerId) {
      const engineerJobs = await Job.find({ engineerId: String(req.query.engineerId) })
        .select('_id')
        .lean();
      filter.jobId = { $in: engineerJobs.map((j) => j._id) };
    }

    const items = await Schedule.find(filter).populate({
      path: 'jobId',
      populate: [
        { path: 'customerId', select: 'name phone addressLine addressLine2 city state zip mapsPin' },
        { path: 'engineerId', select: 'name phone' },
      ],
    });

    const points = items
      .sort((a, b) => +new Date(a.startAt) - +new Date(b.startAt))
      .map((s) => {
        const job = s.jobId as any;
        const customer = job?.customerId;
        return {
          scheduleId: s._id,
          jobId: job?._id,
          jobNumber: job?.jobNumber,
          status: job?.status,
          startAt: s.startAt,
          endAt: s.endAt,
          lat: s.lat ?? customer?.mapsPin?.lat,
          lng: s.lng ?? customer?.mapsPin?.lng,
          mapsUrl:
            (typeof customer?.mapsPin?.url === 'string' && customer.mapsPin.url.trim()) ||
            (s.lat != null && s.lng != null
              ? `https://www.google.com/maps?q=${s.lat},${s.lng}`
              : customer?.mapsPin?.lat != null && customer?.mapsPin?.lng != null
                ? `https://www.google.com/maps?q=${customer.mapsPin.lat},${customer.mapsPin.lng}`
                : undefined),
          customerName: customer?.name,
          customerPhone: customer?.phone,
          // Delivery address snapshot on the job first, then the customer's own address
          address: (() => {
            const d = job?.deliveryAddress?.line1 ? job.deliveryAddress : null;
            const line1 = d ? d.line1 : customer?.addressLine;
            const line2 = d ? d.line2 : customer?.addressLine2;
            const city = d ? d.city : customer?.city;
            const st = d ? d.state : customer?.state;
            const zip = d ? d.zip : customer?.zip;
            return [line1, line2, city, [st, zip].filter(Boolean).join(' ')].filter(Boolean).join(', ');
          })(),
          state: job?.deliveryAddress?.state || customer?.state,
          city: job?.deliveryAddress?.city || customer?.city,
          engineer: job?.engineerId
            ? { _id: job.engineerId._id, name: job.engineerId.name, phone: job.engineerId.phone }
            : null,
        };
      });

    res.json({ success: true, data: points });
  })
);

router.post(
  '/',
  requirePermission('schedules:create', 'schedules:manage', 'schedules:update', 'schedules:update_own'),
  validate(upsertSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const job = await Job.findById(req.body.jobId);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');

    if (job.status !== 'box_ready' && job.status !== 'delivery_scheduled') {
      throw new HttpException(400, 'wrong_stage', 'Delivery can be scheduled once the box is ready');
    }
    // Staff confirmation on the customer's behalf (moves Box Ready → Delivery Scheduled)
    await confirmDeliverySlot(job, {
      startAt: new Date(req.body.startAt),
      endAt: new Date(req.body.endAt),
      confirmedBy: 'staff',
      notes: req.body.notes,
      actorId: req.user.id,
    });

    let schedule = await Schedule.findOne({ jobId: job._id });
    if (!schedule) {
      schedule = await Schedule.create({
        jobId: job._id,
        startAt: new Date(req.body.startAt),
        endAt: new Date(req.body.endAt),
        lat: req.body.lat,
        lng: req.body.lng,
        notes: req.body.notes,
        createdBy: req.user.id,
      });
    } else {
      schedule.startAt = new Date(req.body.startAt);
      schedule.endAt = new Date(req.body.endAt);
      if (req.body.lat !== undefined) schedule.lat = req.body.lat;
      if (req.body.lng !== undefined) schedule.lng = req.body.lng;
      if (req.body.notes !== undefined) schedule.notes = req.body.notes;
      await schedule.save();
    }

    await writeAudit({
      req,
      action: 'schedule',
      resource: 'schedules',
      resourceId: schedule._id.toString(),
      after: schedule.toObject() as any,
    });

    res.status(201).json({ success: true, data: schedule });
  })
);

export default router;
