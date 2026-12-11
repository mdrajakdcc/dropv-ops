import mongoose, { Document, Schema } from 'mongoose';
import { CHECKLIST_TYPES, type ChecklistType } from '@dropv-ops/shared';

export interface IChecklistItem {
  label: string;
  done: boolean;
  doneAt?: Date;
  doneBy?: mongoose.Types.ObjectId;
}

export interface IChecklist extends Document {
  _id: mongoose.Types.ObjectId;
  jobId: mongoose.Types.ObjectId;
  type: ChecklistType;
  items: IChecklistItem[];
  completed: boolean;
  completedAt?: Date;
  completedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const ChecklistSchema = new Schema<IChecklist>(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', required: true },
    type: {
      type: String,
      enum: [...CHECKLIST_TYPES],
      required: true,
    },
    items: [
      {
        label: { type: String, required: true },
        done: { type: Boolean, default: false },
        doneAt: Date,
        doneBy: { type: Schema.Types.ObjectId, ref: 'User' },
      },
    ],
    completed: { type: Boolean, default: false },
    completedAt: { type: Date },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

ChecklistSchema.index({ jobId: 1, type: 1 }, { unique: true });

export const Checklist = mongoose.model<IChecklist>('Checklist', ChecklistSchema);
