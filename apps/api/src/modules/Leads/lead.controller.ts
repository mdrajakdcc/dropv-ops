import { Request, Response } from 'express';
import { Lead, ILead } from './lead.model';
import { recomputeJobTotals, taxRateForState } from '../Tax/salesTax';
import { Customer } from '../Customers/customer.model';
import { Job } from '../Jobs/job.model';
import { Comment } from '../Comments/comment.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { hasPermission } from '../../core/middlewares/requirePermission';
import { createJobWithNumber, defaultDeadlineDays, ensureChecklists } from '../Jobs/job.rules';
import { JOB_STATUSES, timezoneForState } from '@dropv-ops/shared';
import { sendCustomerEmail } from '../Email/email.service';
import { notifyUser } from '../Notifications/notification.service';
import { handoffAfterPayment } from '../Jobs/jobHandoff.service';
import { boxTypeCodeForProduct, requireActiveProduct } from '../Products/productLookup';

function canSeeAllLeads(req: Request) {
  return hasPermission(req, 'leads:read', 'leads:assign', 'leads:approve');
}

/** ownerId may be a raw ObjectId or a populated User document. */
function toId(value: unknown): string | null {
  if (!value) return null;
  const raw = typeof value === 'object' && '_id' in (value as any) ? (value as any)._id : value;
  return raw ? String(raw) : null;
}

function canAccessLead(req: Request, lead: ILead) {
  if (canSeeAllLeads(req)) return true;
  return toId(lead.ownerId) === req.user.id || toId(lead.createdBy) === req.user.id;
}

/** Push lead field changes onto the linked customer and job (when converted). */
async function syncLinkedRecordsFromLead(lead: ILead, patch: Record<string, unknown>) {
  const customer = lead.customerId ? await Customer.findById(lead.customerId) : null;
  if (customer) {
    if (patch.name !== undefined) customer.name = lead.name;
    if (patch.email !== undefined) customer.email = lead.email || undefined;
    if (patch.phone !== undefined) customer.phone = lead.phone || customer.phone;
    if (patch.addressLine2 !== undefined) customer.addressLine2 = lead.addressLine2;
    if (patch.state !== undefined) customer.state = lead.state;
    if (patch.city !== undefined) customer.city = lead.city;
    if (patch.zip !== undefined) customer.zip = lead.zip;
    if (patch.addressLine !== undefined) customer.addressLine = lead.addressLine;
    if (patch.mapsPin !== undefined) {
      const pin = lead.mapsPin;
      if (pin?.lat != null && pin?.lng != null) {
        const url = typeof pin.url === 'string' ? pin.url.trim() : '';
        customer.mapsPin = url
          ? { lat: pin.lat, lng: pin.lng, url }
          : { lat: pin.lat, lng: pin.lng };
      } else {
        customer.mapsPin = undefined;
      }
    }
    await customer.save();
  }

  const job = lead.jobId ? await Job.findById(lead.jobId) : null;

  if (job) {
    if (patch.boxTypeCode !== undefined && lead.boxTypeCode) {
      job.boxTypeCode = lead.boxTypeCode;
    }
    if (patch.productSlug !== undefined && lead.productSlug) {
      job.productSlug = lead.productSlug;
    }
    if (patch.boxColorRal !== undefined && lead.boxColorRal) {
      job.boxColorRal = lead.boxColorRal;
    }
    if (patch.doorColorRal !== undefined && lead.doorColorRal) {
      job.doorColorRal = lead.doorColorRal;
    }
    if (patch.paintType !== undefined && lead.paintType) {
      job.paintType = lead.paintType;
    }
    if (patch.amount !== undefined && lead.amount != null) {
      job.amount = lead.amount;
    }
    if (patch.paymentType !== undefined && lead.paymentType) {
      job.paymentType = lead.paymentType;
    }
    if (patch.depositAmount !== undefined || patch.paymentType !== undefined) {
      if (lead.paymentType === 'deposit' && lead.depositAmount != null) {
        job.depositAmount = lead.depositAmount;
      } else if (lead.paymentType === 'full') {
        job.depositAmount = undefined;
        job.set('depositAmount', undefined);
      }
    }
    await job.save();
  }
}

class LeadController {
  async list(req: Request, res: Response) {
    const filter: Record<string, unknown> = {};
    if (!canSeeAllLeads(req)) {
      filter.$or = [{ ownerId: req.user.id }, { createdBy: req.user.id }];
    }
    if (req.query.stage) filter.stage = req.query.stage;
    if (req.query.source) filter.source = req.query.source;
    const items = await Lead.find(filter)
      .populate('ownerId', 'name email')
      .populate('customerId')
      .sort({ updatedAt: -1 });
    res.json({ success: true, data: items });
  }

  async getById(req: Request, res: Response) {
    const lead = await Lead.findById(req.params.id)
      .populate('ownerId', 'name email')
      .populate('createdBy', 'name email')
      .populate('customerId')
      .populate('jobId');
    if (!lead) throw new HttpException(404, 'not_found', 'Lead not found');
    if (!canAccessLead(req, lead)) {
      throw new HttpException(403, 'forbidden', 'Not your lead');
    }
    res.json({ success: true, data: lead });
  }

  async create(req: Request, res: Response) {
    const ownerId = req.body.ownerId || req.user.id;
    if (req.body.ownerId && req.body.ownerId !== req.user.id && !hasPermission(req, 'leads:assign')) {
      throw new HttpException(403, 'forbidden', 'Cannot assign lead to another user');
    }
    if (req.body.productSlug) {
      const product = await requireActiveProduct(req.body.productSlug);
      req.body.boxTypeCode = boxTypeCodeForProduct(product);
    }
    const lead = await Lead.create({
      ...req.body,
      ownerId,
      createdBy: req.user.id,
      stage: 'new',
    });
    await writeAudit({
      req,
      action: 'create',
      resource: 'leads',
      resourceId: lead._id.toString(),
      after: lead.toObject() as any,
    });
    res.status(201).json({ success: true, data: lead });
  }

  async update(req: Request, res: Response) {
    const lead = await Lead.findById(req.params.id);
    if (!lead) throw new HttpException(404, 'not_found', 'Lead not found');
    if (!canAccessLead(req, lead)) {
      throw new HttpException(403, 'forbidden', 'Not your lead');
    }
    if (req.body.stage === 'confirmed') {
      throw new HttpException(400, 'use_win_endpoint', 'Use POST /leads/:id/win to mark as confirmed');
    }
    if (req.body.productSlug) {
      const product = await requireActiveProduct(req.body.productSlug);
      req.body.boxTypeCode = boxTypeCodeForProduct(product);
    }
    const before = lead.toObject();
    Object.assign(lead, req.body);
    if (req.body.followUpAt !== undefined) {
      lead.followUpAt = req.body.followUpAt ? new Date(req.body.followUpAt) : null;
    }
    if (lead.paymentType !== 'deposit') {
      lead.set('depositAmount', undefined);
    }
    await lead.save();

    // Keep linked customer + job in sync with lead edits
    if (lead.customerId || lead.jobId) {
      await syncLinkedRecordsFromLead(lead, req.body);
    }

    await writeAudit({
      req,
      action: 'update',
      resource: 'leads',
      resourceId: lead._id.toString(),
      before: before as any,
      after: lead.toObject() as any,
    });
    res.json({ success: true, data: lead });
  }

  async assign(req: Request, res: Response) {
    const lead = await Lead.findById(req.params.id);
    if (!lead) throw new HttpException(404, 'not_found', 'Lead not found');
    lead.ownerId = req.body.ownerId;
    await lead.save();
    await notifyUser({
      userId: req.body.ownerId,
      title: 'Lead assigned',
      body: `Lead "${lead.name}" was assigned to you`,
      link: `/leads/${lead._id}`,
    });
    await writeAudit({
      req,
      action: 'assign',
      resource: 'leads',
      resourceId: lead._id.toString(),
      after: { ownerId: lead.ownerId },
    });
    res.json({ success: true, data: lead });
  }

  async win(req: Request, res: Response) {
    const lead = await Lead.findById(req.params.id);
    if (!lead) throw new HttpException(404, 'not_found', 'Lead not found');
    if (!canAccessLead(req, lead)) {
      throw new HttpException(403, 'forbidden', 'Not your lead');
    }
    if (lead.stage === 'confirmed' && lead.jobId) {
      throw new HttpException(400, 'already_won', 'Lead already converted');
    }

    const product = await requireActiveProduct(req.body.productSlug);
    const productSlug = product.slug;
    const boxTypeCode = boxTypeCodeForProduct(product);

    const customerPayload = { ...req.body.customer };
    if (customerPayload.mapsPin?.lat != null && customerPayload.mapsPin?.lng != null) {
      const { lat, lng } = customerPayload.mapsPin;
      const url =
        typeof customerPayload.mapsPin.url === 'string'
          ? customerPayload.mapsPin.url.trim()
          : '';
      if (url) {
        customerPayload.mapsPin = { lat, lng, url };
      } else {
        delete customerPayload.mapsPin;
      }
    }

    customerPayload.country = 'US';
    customerPayload.timezone = timezoneForState(customerPayload.state);
    const customer = await Customer.create({
      ...customerPayload,
      createdBy: req.user.id,
    });

    const deadlines: Record<string, Date> = {};
    const now = Date.now();
    for (const status of JOB_STATUSES) {
      const days = defaultDeadlineDays(status);
      if (days > 0) deadlines[status] = new Date(now + days * 86400000);
    }

    let job;
    try {
      job = await createJobWithNumber({
        leadId: lead._id,
        customerId: customer._id,
        status: 'order_received',
        source: 'manual',
        currency: 'usd',
        orderSubtotal: req.body.amount,
        shipmentFee: req.body.shipmentFee || 0,
        taxRate: req.body.taxRate ?? (await taxRateForState(customer.state)),
        deliveryAddress: {
          line1: customer.addressLine,
          line2: customer.addressLine2,
          city: customer.city,
          state: customer.state,
          zip: customer.zip,
          country: 'US',
        },
        timezone: customer.timezone,
        boxTypeCode,
        productSlug,
        boxColorRal: req.body.boxColorRal,
        doorColorRal: req.body.doorColorRal,
        paintType: req.body.paintType,
        amount: req.body.amount,
        paymentType: req.body.paymentType,
        paymentStatus: req.body.paymentStatus,
        depositAmount: req.body.depositAmount,
        expectedDeliveryAt: req.body.expectedDeliveryAt
          ? new Date(req.body.expectedDeliveryAt)
          : undefined,
        salesOwnerId: lead.ownerId,
        stageDeadlines: deadlines,
        createdBy: req.user.id,
        survey: { completed: false, formUrl: process.env.SURVEY_FORM_URL },
      });
    } catch (err) {
      await Customer.findByIdAndDelete(customer._id);
      throw err;
    }

    // Tax + total
    recomputeJobTotals(job);
    await job.save();

    await ensureChecklists(job._id.toString());

    const notes =
      typeof req.body.notes === 'string' ? req.body.notes.trim() : lead.notes?.trim() || '';
    if (notes) {
      lead.notes = notes;
      await Comment.create({
        jobId: job._id,
        body: `Lead notes:\n${notes}`,
        authorId: req.user.id,
      });
    }

    lead.stage = 'confirmed';
    lead.customerId = customer._id;
    lead.jobId = job._id;
    lead.boxTypeCode = boxTypeCode;
    lead.productSlug = productSlug;
    lead.boxColorRal = req.body.boxColorRal;
    lead.doorColorRal = req.body.doorColorRal;
    lead.paintType = req.body.paintType;
    lead.amount = req.body.amount;
    lead.paymentType = req.body.paymentType;
    lead.depositAmount =
      req.body.paymentType === 'deposit' ? req.body.depositAmount : undefined;
    await lead.save();

    await sendCustomerEmail('order_received', job, { triggeredBy: req.user.id });

    await writeAudit({
      req,
      action: 'win',
      resource: 'leads',
      resourceId: lead._id.toString(),
      after: {
        jobId: job._id,
        customerId: customer._id,
        jobStatus: job.status,
        engineerId: job.engineerId,
        productSlug,
      },
    });

    res.status(201).json({
      success: true,
      data: { lead, customer, job },
    });
  }

  async updatePayment(req: Request, res: Response) {
    const lead = await Lead.findById(req.params.id);
    if (!lead) throw new HttpException(404, 'not_found', 'Lead not found');
    if (!canAccessLead(req, lead)) {
      throw new HttpException(403, 'forbidden', 'Not your lead');
    }
    if (!lead.jobId) {
      throw new HttpException(
        400,
        'no_job',
        'Convert this lead to a job before updating payment, or set payment status on the convert form'
      );
    }

    const job = await Job.findById(lead.jobId);
    if (!job) throw new HttpException(404, 'not_found', 'Linked job not found');

    job.paymentStatus = req.body.paymentStatus;
    await job.save();
    await handoffAfterPayment(job);

    await writeAudit({
      req,
      action: 'lead_payment',
      resource: 'leads',
      resourceId: lead._id.toString(),
      after: {
        jobId: job._id,
        paymentStatus: job.paymentStatus,
        status: job.status,
        engineerId: job.engineerId,
      },
    });

    res.json({ success: true, data: { lead, job } });
  }
}

export const leadController = new LeadController();
