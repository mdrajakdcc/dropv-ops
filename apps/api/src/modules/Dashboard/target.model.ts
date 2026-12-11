export const TARGET_ROLE_KEYS = ['csr', 'sales_manager', 'mechanical_technician', 'hardware_engineer', 'software_engineer', 'driver'] as const;
export type TargetRoleKey = (typeof TARGET_ROLE_KEYS)[number];
import mongoose, { Document, Schema } from 'mongoose';

export interface IPerformanceTarget extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  roleKey: TargetRoleKey;
  metric: 'leads_won' | 'orders_completed' | 'revenue';
  period: string; // YYYY-MM
  target: number;
  createdAt: Date;
  updatedAt: Date;
}

const PerformanceTargetSchema = new Schema<IPerformanceTarget>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roleKey: { type: String, enum: TARGET_ROLE_KEYS, required: true },
    metric: { type: String, enum: ['leads_won', 'orders_completed', 'revenue'], required: true },
    period: { type: String, required: true },
    target: { type: Number, required: true },
  },
  { timestamps: true }
);

PerformanceTargetSchema.index({ userId: 1, period: 1, metric: 1 }, { unique: true });

export const PerformanceTarget = mongoose.model<IPerformanceTarget>(
  'PerformanceTarget',
  PerformanceTargetSchema
);
