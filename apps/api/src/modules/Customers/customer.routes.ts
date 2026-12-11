import { Router, Request, Response } from 'express';
import { Customer } from './customer.model';
import { Lead } from '../Leads/lead.model';
import { Job } from '../Jobs/job.model';
import { Upload } from '../Uploads/upload.model';
import { deleteS3Object } from '../Uploads/upload.s3';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { hasPermission, requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import fs from 'fs';
import path from 'path';

const router = Router();
router.use(jwtBearerAuth());

function canSeeAllCustomers(req: Request) {
  return hasPermission(req, 'customers:read');
}

router.get(
  '/',
  requirePermission('customers:read', 'customers:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    const filter: Record<string, unknown> = { anonymizedAt: null };
    if (!canSeeAllCustomers(req)) {
      filter.createdBy = req.user.id;
    }
    const items = await Customer.find(filter).sort({ createdAt: -1 });
    res.json({ success: true, data: items });
  })
);

router.get(
  '/:id',
  requirePermission('customers:read', 'customers:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    const item = await Customer.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Customer not found');
    if (
      !canSeeAllCustomers(req) &&
      item.createdBy?.toString() !== req.user.id
    ) {
      throw new HttpException(403, 'forbidden', 'Not allowed to view this customer');
    }
    res.json({ success: true, data: item });
  })
);

/** GDPR-style anonymize on request */
router.post(
  '/:id/delete-data',
  requirePermission('customers:delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const customer = await Customer.findById(req.params.id);
    if (!customer) throw new HttpException(404, 'not_found', 'Customer not found');

    const before = {
      name: customer.name,
      email: customer.email,
      phone: customer.phone,
    };

    customer.name = 'REDACTED';
    customer.email = `redacted-${customer._id}@deleted.local`;
    customer.phone = '0000000000';
    customer.companyName = undefined;
    customer.addressLine = undefined;
    customer.addressLine2 = undefined;
    customer.zip = undefined;
    customer.mapsPin = undefined;
    customer.anonymizedAt = new Date();
    await customer.save();

    await Lead.updateMany(
      { customerId: customer._id },
      {
        $set: {
          name: 'REDACTED',
          email: customer.email,
          phone: '0000000000',
          notes: '',
        },
      }
    );

    const uploads = await Upload.find({
      jobId: { $in: await Job.find({ customerId: customer._id }).distinct('_id') },
    });
    const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
    for (const u of uploads) {
      if (u.s3Key) {
        try {
          await deleteS3Object(u.s3Key, u.s3Bucket);
        } catch {
          // Best-effort delete; continue anonymizing DB records
        }
      } else {
        const fp = path.join(uploadRoot, u.filename);
        if (fs.existsSync(fp)) fs.unlinkSync(fp);
      }
      await u.deleteOne();
    }

    await writeAudit({
      req,
      action: 'gdpr_delete',
      resource: 'customers',
      resourceId: customer._id.toString(),
      before,
      after: { anonymizedAt: customer.anonymizedAt },
    });

    res.json({ success: true, message: 'Customer data anonymized' });
  })
);

export default router;
