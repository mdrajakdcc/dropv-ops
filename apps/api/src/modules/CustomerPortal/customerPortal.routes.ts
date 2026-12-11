import { Router, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import {
  BRAND,
  STAGE_META,
  formatWindow,
  formatDateTime,
  productLabelFromJob,
} from '@dropv-ops/shared';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { HttpException } from '../../core/error-handlers/httpException';
import { Job, Schedule } from '../Jobs/job.model';
import { Customer } from '../Customers/customer.model';
import { Upload } from '../Uploads/upload.model';
import { createPresignedGetUrl } from '../Uploads/upload.s3';
import { publicPickSlotSchema, publicSignatureSchema } from '../Jobs/job.validator';
import { completeWithSignature, confirmDeliverySlot } from '../Jobs/job.controller';
import { notifyAdminsJobProgress, handoffContextFromJob } from '../Jobs/jobHandoff.service';
import { writeAudit } from '../Audit/audit.service';
import { resolvePublicToken } from './publicToken.model';
import { DELIVERY_ACKNOWLEDGEMENT, buildEmailContext, jobTimezone } from '../Email/email.service';

/**
 * Customer-facing endpoints reached from emailed links (no login).
 * Each link carries a single-purpose random token; only its hash is stored.
 */
const router = Router();

router.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

function invalidLink(): never {
  throw new HttpException(
    404,
    'link_invalid',
    `This link is invalid or has expired. Please contact ${BRAND.supportEmail} for a new one.`
  );
}

async function loadForToken(raw: string, purpose: 'schedule' | 'signature') {
  const token = await resolvePublicToken(raw, purpose);
  if (!token) invalidLink();
  const job = await Job.findById(token.jobId);
  if (!job) invalidLink();
  return { token, job };
}

async function summary(job: InstanceType<typeof Job>) {
  const { ctx } = await buildEmailContext(job);
  return {
    jobNumber: job.jobNumber,
    status: job.status,
    statusLabel: STAGE_META[job.status].customerLabel,
    customerFirstName: ctx.firstName,
    product: productLabelFromJob({
      boxTypeCode: job.boxTypeCode,
      boxColorRal: job.boxColorRal,
      doorColorRal: job.doorColorRal,
      paintType: job.paintType,
    }),
    address: ctx.address,
    timezoneLabel: ctx.timezoneLabel,
    support: { email: BRAND.supportEmail, phone: BRAND.supportPhone },
  };
}

// ── Delivery scheduling ────────────────────────────────────────────────

router.get(
  '/schedule/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const { job } = await loadForToken(req.params.token, 'schedule');
    const tz = await jobTimezone(job);
    const schedule = await Schedule.findOne({ jobId: job._id }).lean();
    res.json({
      success: true,
      data: {
        ...(await summary(job)),
        canPick: job.status === 'box_ready' && (job.proposedSlots || []).length > 0,
        canReschedule: job.status === 'delivery_scheduled',
        slots: (job.proposedSlots || []).map((s, i) => ({
          index: i,
          label: formatWindow(s.startAt, s.endAt, tz),
          startAt: s.startAt,
          endAt: s.endAt,
        })),
        confirmed: schedule
          ? {
              label: formatWindow(schedule.startAt, schedule.endAt, tz),
              by: job.scheduleConfirmedBy || null,
            }
          : null,
        changeRequested: job.slotChangeRequest || null,
      },
    });
  })
);

router.post(
  '/schedule/:token',
  validate(publicPickSlotSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { job } = await loadForToken(req.params.token, 'schedule');
    const ctx = await handoffContextFromJob(job);
    const link = `/jobs/${job._id}`;

    if ('requestChange' in req.body) {
      if (!['box_ready', 'delivery_scheduled'].includes(job.status)) invalidLink();
      job.slotChangeRequest = String(req.body.requestChange).trim();
      await job.save();
      await notifyAdminsJobProgress(
        ctx,
        'Customer requested another delivery time',
        link,
        [],
        'Delivery time request',
        job.slotChangeRequest
      );
      res.json({ success: true, data: { requested: true } });
      return;
    }

    if (job.status !== 'box_ready') {
      throw new HttpException(
        409,
        'already_scheduled',
        'Your delivery is already scheduled. To change it, use “request another time”.'
      );
    }
    const slot = (job.proposedSlots || [])[req.body.slotIndex];
    if (!slot) throw new HttpException(400, 'invalid_slot', 'Please choose one of the offered times');
    if (new Date(slot.startAt).getTime() < Date.now()) {
      throw new HttpException(400, 'slot_in_past', 'That time has passed — please request another time');
    }

    await confirmDeliverySlot(job, {
      startAt: new Date(slot.startAt),
      endAt: new Date(slot.endAt),
      confirmedBy: 'customer',
    });
    await writeAudit({
      req,
      action: 'delivery_confirmed',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { startAt: slot.startAt, endAt: slot.endAt, by: 'customer' },
    } as any);
    const tz = await jobTimezone(job);
    res.json({ success: true, data: { confirmed: formatWindow(slot.startAt, slot.endAt, tz) } });
  })
);

// ── Delivery signature & acknowledgement ──────────────────────────────

router.get(
  '/sign/:token',
  asyncHandler(async (req: Request, res: Response) => {
    const { job } = await loadForToken(req.params.token, 'signature');
    const tz = await jobTimezone(job);
    const customer = await Customer.findById(job.customerId).select('name').lean();
    const photo = await Upload.findOne({ jobId: job._id, kind: 'delivery_photo', status: 'completed' })
      .sort({ createdAt: -1 })
      .lean<any>();
    let photoUrl: string | null = null;
    if (photo) {
      photoUrl = photo.s3Key ? await createPresignedGetUrl(photo.s3Key, photo.s3Bucket) : photo.path;
    }
    res.json({
      success: true,
      data: {
        ...(await summary(job)),
        customerName: customer?.name || '',
        boxSerial: job.deviceSerial || null,
        deliveredAt: job.deliveredAt ? formatDateTime(job.deliveredAt, tz) : null,
        deliveryPhotoUrl: photoUrl,
        acknowledgement: DELIVERY_ACKNOWLEDGEMENT,
        canSign: job.status === 'delivered',
        signed: job.legalAcceptance?.accepted
          ? {
              by: job.legalAcceptance.signedByName,
              at: job.legalAcceptance.signedAt ? formatDateTime(job.legalAcceptance.signedAt, tz) : null,
            }
          : null,
      },
    });
  })
);

router.post(
  '/sign/:token',
  validate(publicSignatureSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const { token, job } = await loadForToken(req.params.token, 'signature');
    if (job.status !== 'delivered') {
      throw new HttpException(409, 'not_signable', 'This order has already been signed or is not delivered yet');
    }
    await completeWithSignature(job, {
      signedByName: req.body.signedByName,
      signatureDataUrl: req.body.signatureDataUrl,
      ip: req.ip,
      userAgent: req.get('user-agent') || '',
    });
    token.usedAt = new Date();
    await token.save();
    await writeAudit({
      req,
      action: 'customer_signature',
      resource: 'jobs',
      resourceId: job._id.toString(),
      after: { signedByName: req.body.signedByName, via: 'public_link' },
    } as any);
    res.json({ success: true, data: { completed: true } });
  })
);

export default router;
