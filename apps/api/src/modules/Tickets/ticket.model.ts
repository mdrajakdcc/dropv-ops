import mongoose, { Document, Schema } from 'mongoose';
import type { TicketStatus } from '@dropv-ops/shared';

export interface ITicket extends Document {
  _id: mongoose.Types.ObjectId;
  jobId?: mongoose.Types.ObjectId | null;
  customerId?: mongoose.Types.ObjectId | null;
  title: string;
  description: string;
  status: TicketStatus;
  source: 'survey_low_score' | 'manual';
  surveyScore?: number;
  assigneeId?: mongoose.Types.ObjectId | null;
  createdBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const TicketSchema = new Schema<ITicket>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', default: null },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved', 'closed'],
      default: 'open',
    },
    source: { type: String, enum: ['survey_low_score', 'manual'], default: 'manual' },
    surveyScore: { type: Number },
    assigneeId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

TicketSchema.index({ assigneeId: 1, createdAt: -1 });
TicketSchema.index({ createdBy: 1, createdAt: -1 });

export const Ticket = mongoose.model<ITicket>('Ticket', TicketSchema);
