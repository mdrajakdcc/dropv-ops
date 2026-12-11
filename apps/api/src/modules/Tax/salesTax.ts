import { Router, Request, Response } from 'express';
import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import { US_STATE_CODES, roundMoney, salesTaxAmount } from '@dropv-ops/shared';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { validate } from '../../core/middlewares/validate';
import type { IJob } from '../Jobs/job.model';

/**
 * Default sales tax rate (%) per US state. Admin-editable; each job can override its own rate.
 * States with no row use 0 (or SALES_TAX_DEFAULT_RATE when set).
 */
export interface ISalesTaxRate {
  state: string;
  rate: number;
  updatedBy?: mongoose.Types.ObjectId;
}

const salesTaxRateSchema = new Schema<ISalesTaxRate>(
  {
    state: { type: String, required: true, unique: true, uppercase: true, enum: [...US_STATE_CODES] },
    rate: { type: Number, required: true, min: 0, max: 20 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

export const SalesTaxRate = mongoose.model<ISalesTaxRate>('SalesTaxRate', salesTaxRateSchema);

export async function taxRateForState(state?: string | null): Promise<number> {
  const fallback = Number(process.env.SALES_TAX_DEFAULT_RATE) || 0;
  if (!state) return fallback;
  const row = await SalesTaxRate.findOne({ state: state.toUpperCase() }).lean();
  return row ? row.rate : fallback;
}

/** Recompute tax + total on a job from subtotal, discount, shipping and its tax rate. */
export function recomputeJobTotals(job: IJob) {
  const subtotal =
    job.orderSubtotal ??
    ((job.orderItems || []).reduce((s, i) => s + (i.lineTotal || 0), 0) || job.amount || 0);
  const discount = job.promoDiscount || 0;
  const shipping = job.shipmentFee || 0;
  const taxable = Math.max(0, subtotal - discount);
  job.taxAmount = salesTaxAmount(taxable, job.taxRate || 0);
  job.orderTotal = roundMoney(taxable + shipping + job.taxAmount);
}

const upsertSchema = z.object({
  rates: z
    .array(
      z.object({
        state: z.enum(US_STATE_CODES as unknown as [string, ...string[]]),
        rate: z.number().min(0).max(20),
      })
    )
    .max(60),
});

export const salesTaxRoutes = Router();
salesTaxRoutes.use(jwtBearerAuth());

salesTaxRoutes.get(
  '/',
  requirePermission('jobs:read', 'jobs:read_own'),
  asyncHandler(async (_req: Request, res: Response) => {
    const rows = await SalesTaxRate.find().sort({ state: 1 }).lean();
    res.json({ success: true, data: rows, defaultRate: Number(process.env.SALES_TAX_DEFAULT_RATE) || 0 });
  })
);

salesTaxRoutes.get(
  '/:state',
  requirePermission('jobs:read', 'jobs:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    res.json({ success: true, data: { state: req.params.state.toUpperCase(), rate: await taxRateForState(req.params.state) } });
  })
);

salesTaxRoutes.put(
  '/',
  requirePermission('integrations:manage'),
  validate(upsertSchema),
  asyncHandler(async (req: Request, res: Response) => {
    const rates = req.body.rates as Array<{ state: string; rate: number }>;
    for (const r of rates) {
      await SalesTaxRate.updateOne(
        { state: r.state },
        { $set: { rate: r.rate, updatedBy: req.user.id } },
        { upsert: true }
      );
    }
    const rows = await SalesTaxRate.find().sort({ state: 1 }).lean();
    res.json({ success: true, data: rows });
  })
);
