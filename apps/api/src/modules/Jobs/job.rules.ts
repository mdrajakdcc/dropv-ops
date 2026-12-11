import type { ChecklistType, JobStatus, JobFlowContext, RequirementKey } from '@dropv-ops/shared';
import {
  DEFAULT_CHECKLIST_ITEMS,
  REQUIREMENT_META,
  assigneeRoleFor,
  getNextStatus,
  getRequirementKeys,
  isValidZip,
} from '@dropv-ops/shared';
import { HttpException } from '../../core/error-handlers/httpException';
import { Job, IJob, Schedule } from './job.model';
import { Customer } from '../Customers/customer.model';
import { Checklist } from '../Checklists/checklist.model';
import { Upload } from '../Uploads/upload.model';
import { User } from '../Users/user.model';

export async function ensureChecklists(jobId: string) {
  for (const type of Object.keys(DEFAULT_CHECKLIST_ITEMS) as ChecklistType[]) {
    const defaults = DEFAULT_CHECKLIST_ITEMS[type];
    if (!defaults.length) continue;
    const exists = await Checklist.findOne({ jobId, type });
    if (!exists) {
      await Checklist.create({
        jobId,
        type,
        items: defaults.map((label) => ({ label, done: false })),
      });
      continue;
    }

    // Sync with current defaults: add missing labels, drop retired ones
    const existingLabels = new Set(exists.items.map((i) => i.label));
    const defaultSet = new Set(defaults);
    let changed = false;
    for (const label of defaults) {
      if (!existingLabels.has(label)) {
        exists.items.push({ label, done: false });
        changed = true;
      }
    }
    const pruned = exists.items.filter((i) => defaultSet.has(i.label));
    if (pruned.length !== exists.items.length) {
      exists.items = pruned;
      changed = true;
    }
    if (changed) {
      exists.markModified('items');
      exists.completed = exists.items.every((i) => i.done);
      if (!exists.completed) {
        exists.completedAt = undefined;
        exists.completedBy = null;
      }
      await exists.save();
    }
  }
}

/** The dropV flow is linear; kept for API compatibility with callers. */
export async function getFlowContext(_job: IJob): Promise<JobFlowContext> {
  return {};
}

export type RequirementState = {
  key: RequirementKey;
  label: string;
  met: boolean;
  detail: string;
  tab: string;
  capability: string;
  ownerLabel: string;
};

async function checklistState(jobId: string, type: ChecklistType) {
  const checklist = await Checklist.findOne({ jobId, type });
  if (!checklist) {
    return { met: false, detail: 'Not started' };
  }
  const done = checklist.items.filter((i: { done: boolean }) => i.done).length;
  return {
    met: Boolean(checklist.completed),
    detail: `${done}/${checklist.items.length} items done`,
  };
}

async function uploadCount(jobId: unknown, kind: string) {
  return Upload.countDocuments({ jobId, kind, status: 'completed' });
}

/** Effective delivery address: job snapshot, else customer record. */
export async function resolveDeliveryAddress(job: IJob) {
  const a = job.deliveryAddress || {};
  if (a.line1 && a.city && a.state && a.zip) return a;
  const customer = await Customer.findById(job.customerId).lean<any>();
  return {
    line1: a.line1 || customer?.addressLine || '',
    line2: a.line2 || customer?.addressLine2 || '',
    city: a.city || customer?.city || '',
    state: a.state || customer?.state || '',
    zip: a.zip || customer?.zip || '',
    country: 'US',
  };
}

/**
 * Live state of every prerequisite gating the move into `toStatus`.
 * Single source of truth for the readiness UI and for transition guards.
 */
export async function computeRequirements(
  job: IJob,
  toStatus: JobStatus,
  ctx: JobFlowContext
): Promise<RequirementState[]> {
  const keys = getRequirementKeys(job.status, toStatus, ctx);
  const states: RequirementState[] = [];
  const jobId = job._id.toString();

  for (const key of keys) {
    let met = false;
    let detail = '';
    switch (key) {
      case 'order_details': {
        const customer = await Customer.findById(job.customerId).lean<any>();
        const addr = await resolveDeliveryAddress(job);
        const missing: string[] = [];
        if (!customer?.phone) missing.push('phone');
        if (!addr.line1 || !addr.city || !addr.state) missing.push('address');
        if (!isValidZip(addr.zip)) missing.push('ZIP');
        met = missing.length === 0;
        detail = met
          ? `${addr.line1}, ${addr.city}, ${addr.state} ${addr.zip}`
          : `Missing ${missing.join(', ')}`;
        break;
      }
      case 'payment_confirmed':
        met = job.paymentStatus === 'paid' || job.paymentStatus === 'partial';
        detail = met ? `Payment ${job.paymentStatus}` : `Payment ${job.paymentStatus} (${job.paymentType})`;
        break;
      case 'mechanical_checklist':
      case 'hardware_checklist':
      case 'software_checklist': {
        const type = key.replace('_checklist', '') as ChecklistType;
        const st = await checklistState(jobId, type);
        met = st.met;
        detail = st.detail;
        break;
      }
      case 'mechanical_photo': {
        const count = await uploadCount(job._id, 'mechanical_photo');
        met = count >= 1;
        detail = count ? `${count} uploaded` : 'Box photo not uploaded';
        break;
      }
      case 'device_serial':
        met = Boolean(job.deviceSerial?.trim()) && Boolean(job.inventorySerial?.trim());
        detail = met
          ? `Box ${job.deviceSerial} · Tablet ${job.inventorySerial}`
          : !job.deviceSerial?.trim()
            ? 'Box serial not set'
            : 'Tablet serial not set';
        break;
      case 'delivery_slot': {
        const schedule = await Schedule.findOne({ jobId: job._id }).lean();
        met = Boolean(schedule && job.scheduleConfirmedAt);
        detail = met
          ? `Confirmed by ${job.scheduleConfirmedBy || 'staff'}`
          : job.proposedSlots?.length
            ? 'Waiting for customer to pick a time'
            : 'No delivery time proposed yet';
        break;
      }
      case 'delivery_proof': {
        const count = await uploadCount(job._id, 'delivery_photo');
        met = count >= 1;
        detail = count ? `${count} uploaded` : 'Proof of delivery photo missing';
        break;
      }
      case 'legal_signed':
        met =
          Boolean(job.legalAcceptance?.accepted) && Boolean(job.legalAcceptance?.signatureDataUrl);
        detail = met
          ? `Signed by ${job.legalAcceptance?.signedByName || 'customer'}`
          : 'Customer has not signed yet';
        break;
      case 'assignee': {
        const requiredRole = assigneeRoleFor(toStatus);
        // Assignee is picked on advance, or the least-loaded person is auto-assigned
        met = true;
        detail = requiredRole
          ? `${requiredRole.replace(/_/g, ' ')} picked on advance (auto-assigned if empty)`
          : 'Assigned on advance';
        break;
      }
    }
    const meta = REQUIREMENT_META[key];
    states.push({
      key,
      label: meta.label,
      met,
      detail,
      tab: meta.tab,
      capability: meta.capability,
      ownerLabel: meta.ownerLabel,
    });
  }

  return states;
}

const REQUIREMENT_ERROR: Record<RequirementKey, { code: string; message: string }> = {
  order_details: {
    code: 'order_details_required',
    message: 'Customer phone and a full US delivery address (with ZIP) are required',
  },
  payment_confirmed: {
    code: 'payment_required',
    message: 'Payment must be confirmed before the box goes out for delivery',
  },
  mechanical_checklist: {
    code: 'checklists_incomplete',
    message: 'Mechanical checklist must be completed before Hardware',
  },
  mechanical_photo: {
    code: 'photos_required',
    message: 'Upload a box photo (mechanical QA) before Hardware',
  },
  hardware_checklist: {
    code: 'checklists_incomplete',
    message: 'Hardware checklist must be completed before Software',
  },
  device_serial: {
    code: 'device_required',
    message: 'Box and tablet serial numbers are required before Software',
  },
  software_checklist: {
    code: 'checklists_incomplete',
    message: 'Software checklist must be completed before the box is ready',
  },
  delivery_slot: {
    code: 'delivery_slot_required',
    message: 'A delivery date & time must be confirmed by the customer or staff',
  },
  delivery_proof: {
    code: 'photos_required',
    message: 'Upload a proof of delivery photo before marking Delivered',
  },
  legal_signed: {
    code: 'legal_required',
    message: 'The customer must sign the delivery acknowledgement',
  },
  assignee: { code: 'assignee_required', message: 'A person must be assigned for this status' },
};

export async function assertCanTransition(
  job: IJob,
  toStatus: JobStatus,
  opts: { allowAnyTarget?: boolean } = {}
): Promise<void> {
  const ctx = await getFlowContext(job);

  if (!opts.allowAnyTarget) {
    const next = getNextStatus(job.status, ctx);
    if (!next) {
      throw new HttpException(400, 'job_closed', 'Job is already completed');
    }
    if (toStatus !== next) {
      throw new HttpException(
        400,
        'not_next_stage',
        `Jobs move one stage at a time — the next stage is "${next.replace(/_/g, ' ')}"`
      );
    }
  }

  await ensureChecklists(job._id.toString());

  const requirements = await computeRequirements(job, toStatus, ctx);
  for (const r of requirements) {
    if (r.key === 'assignee') continue;
    if (!r.met) {
      const err = REQUIREMENT_ERROR[r.key];
      throw new HttpException(400, err.code, err.message);
    }
  }
}

export function defaultDeadlineDays(status: JobStatus): number {
  const map: Partial<Record<JobStatus, number>> = {
    order_received: 1,
    order_confirmed: 1,
    box_mechanical: 3,
    box_hardware: 2,
    box_software: 2,
    box_ready: 3,
    delivery_scheduled: 7,
    out_for_delivery: 1,
    delivered: 3,
    completed: 0,
  };
  return map[status] ?? 7;
}

export async function nextJobNumber(): Promise<string> {
  const year = new Date().getFullYear().toString().slice(-2);
  const prefix = `DV-${year}-`;
  // Sequence from the highest number in use, not the document count: deleted
  // jobs would otherwise make the count reuse an existing (unique) number.
  const last = await Job.findOne({ jobNumber: new RegExp(`^${prefix}\\d+$`) })
    .sort({ jobNumber: -1 })
    .select('jobNumber')
    .lean();
  const lastSeq = last ? Number.parseInt(last.jobNumber.slice(prefix.length), 10) : 0;
  const next = Number.isFinite(lastSeq) ? lastSeq + 1 : 1;
  return `${prefix}${String(next).padStart(5, '0')}`;
}

function isDuplicateJobNumber(err: any) {
  return (
    err?.code === 11000 &&
    Boolean(err?.keyPattern?.jobNumber ?? err?.keyValue?.jobNumber)
  );
}

/** Create a job, retrying when a concurrent create takes the same job number. */
export async function createJobWithNumber(
  data: Record<string, unknown>,
  attempts = 5
): Promise<IJob> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await Job.create({ ...data, jobNumber: await nextJobNumber() });
    } catch (err: any) {
      if (attempt >= attempts || !isDuplicateJobNumber(err)) throw err;
    }
  }
}
