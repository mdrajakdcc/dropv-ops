import type { AssigneeRoleRequirement, HandoffContext, JobStatus, PaymentStatus } from '@dropv-ops/shared';
import {
  STAGE_ASSIGNEE_FIELD,
  assigneeRoleFor,
  handoffAdminJobStep,
  handoffMainStage,
  handoffQueueAlert,
  productLabelFromJob,
} from '@dropv-ops/shared';
import { Job, IJob, addJobParticipants } from './job.model';
import { Customer } from '../Customers/customer.model';
import { User } from '../Users/user.model';
import { Role } from '../Roles/role.model';
import { notifyHandoff, notifyUser, absoluteOpsLink } from '../Notifications/notification.service';
import { onJobStatusChanged } from '../Email/email.service';

/** Job + customer + product for WhatsApp / in-app handoff copy */
export async function handoffContextFromJob(job: IJob): Promise<HandoffContext> {
  const customer = await Customer.findById(job.customerId).select('name').lean();
  return {
    jobNumber: job.jobNumber,
    customerName: customer?.name || undefined,
    product: productLabelFromJob({
      boxTypeCode: job.boxTypeCode,
      boxColorRal: job.boxColorRal,
      doorColorRal: job.doorColorRal,
      paintType: job.paintType,
    }),
  };
}

/** Soft cap of open jobs per person, per stage role (env override). */
const MAX_OPEN_ENV: Record<AssigneeRoleRequirement, string> = {
  mechanical_technician: 'MECH_MAX_OPEN_JOBS',
  hardware_engineer: 'HW_MAX_OPEN_JOBS',
  software_engineer: 'SW_MAX_OPEN_JOBS',
  driver: 'DRIVER_MAX_OPEN_JOBS',
};

function maxOpenJobs(envKey: string, fallback: number): number {
  const n = parseInt(process.env[envKey] || String(fallback), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function isPaymentConfirmed(status: PaymentStatus | string): boolean {
  return status === 'paid' || status === 'partial';
}

/** Prefer under soft cap; if everyone is busy, still pick the least-loaded person. */
function pickBestAssignee(
  ids: string[],
  countById: Map<string, number>,
  maxOpen: number
): string | null {
  let bestUnderCap: { id: string; count: number } | null = null;
  let bestOverall: { id: string; count: number } | null = null;
  for (const id of ids) {
    const count = countById.get(id) || 0;
    if (!bestOverall || count < bestOverall.count || (count === bestOverall.count && id < bestOverall.id)) {
      bestOverall = { id, count };
    }
    if (count >= maxOpen) continue;
    if (!bestUnderCap || count < bestUnderCap.count || (count === bestUnderCap.count && id < bestUnderCap.id)) {
      bestUnderCap = { id, count };
    }
  }
  return bestUnderCap?.id ?? bestOverall?.id ?? null;
}

/** Least-loaded active user with the stage's role, counting jobs currently in `stage`. */
export async function pickLeastLoadedForStage(stage: JobStatus): Promise<string | null> {
  const roleKey = assigneeRoleFor(stage);
  if (!roleKey) return null;
  const role = await Role.findOne({ key: roleKey }).select('_id');
  if (!role) return null;
  const people = await User.find({ roleIds: role._id, deletedAt: null, isActive: true })
    .select('_id')
    .sort({ createdAt: 1 });
  if (!people.length) return null;

  const counts = await Job.aggregate<{ _id: unknown; count: number }>([
    { $match: { engineerId: { $in: people.map((p) => p._id) }, status: stage } },
    { $group: { _id: '$engineerId', count: { $sum: 1 } } },
  ]);
  const countById = new Map<string, number>();
  for (const row of counts) countById.set(String(row._id), row.count);
  return pickBestAssignee(
    people.map((p) => p._id.toString()),
    countById,
    maxOpenJobs(MAX_OPEN_ENV[roleKey], 5)
  );
}

type WhatsappPayload = { templateName: 'ops_team_next_step'; templateParams: string[] };

/** Notify every active user with the given role key (in-app + optional WhatsApp). */
export async function notifyUsersByRole(
  roleKey: string,
  opts: { title: string; body: string; link?: string; excludeUserIds?: string[]; whatsapp?: WhatsappPayload }
) {
  const role = await Role.findOne({ key: roleKey }).select('_id');
  if (!role) return;
  const exclude = new Set((opts.excludeUserIds || []).map(String).filter(Boolean));
  const users = await User.find({ roleIds: role._id, deletedAt: null, isActive: true }).select('_id');
  await Promise.all(
    users
      .filter((u) => !exclude.has(u._id.toString()))
      .map((u) =>
        notifyUser({
          userId: u._id.toString(),
          title: opts.title,
          body: opts.whatsapp ? `${opts.body}\n${absoluteOpsLink(opts.link)}` : opts.body,
          link: opts.link,
          whatsapp: opts.whatsapp,
        })
      )
  );
}

export async function notifyAllAdmins(opts: {
  title: string;
  body: string;
  link?: string;
  excludeUserIds?: string[];
  whatsapp?: WhatsappPayload;
}) {
  await notifyUsersByRole('admin', opts);
}

/** New orders: CSR agents, sales managers + Admins (deduped). */
export async function notifyCsrsAndAdmins(opts: {
  title: string;
  body: string;
  link?: string;
  whatsapp?: WhatsappPayload;
}) {
  const roles = await Role.find({ key: { $in: ['admin', 'csr', 'sales_manager'] } }).select('_id');
  if (!roles.length) return;
  const users = await User.find({
    roleIds: { $in: roles.map((r) => r._id) },
    deletedAt: null,
    isActive: true,
  }).select('_id');
  const seen = new Set<string>();
  await Promise.all(
    users.map((u) => {
      const id = u._id.toString();
      if (seen.has(id)) return Promise.resolve();
      seen.add(id);
      return notifyUser({
        userId: id,
        title: opts.title,
        body: opts.whatsapp ? `${opts.body}\n${absoluteOpsLink(opts.link)}` : opts.body,
        link: opts.link,
        whatsapp: opts.whatsapp,
      });
    })
  );
}

/** CC admins on milestone job-status updates (in-app + WhatsApp if enabled). */
export async function notifyAdminsJobProgress(
  ctx: HandoffContext,
  stageLabel: string,
  link: string,
  excludeUserIds: Array<string | null | undefined> = [],
  completed?: string,
  next?: string
) {
  const adminWa = handoffAdminJobStep({ ...ctx, stageLabel, completed, next });
  await notifyAllAdmins({
    title: adminWa.title,
    body: adminWa.body,
    link,
    excludeUserIds: excludeUserIds.map((id) => String(id || '')).filter(Boolean),
    whatsapp: { templateName: adminWa.templateName, templateParams: adminWa.templateParams },
  });
}

/**
 * Move a job into `toStatus`, assigning the stage owner (given, or least-loaded),
 * then notify the team and email the customer. Requirement checks are the caller's job.
 */
export async function moveJobToStage(
  job: IJob,
  toStatus: JobStatus,
  opts: { assigneeId?: string | null; actorId?: string | null } = {}
): Promise<{ assigneeId: string | null; noFreeAssignee: boolean }> {
  const fromStatus = job.status;
  const role = assigneeRoleFor(toStatus);
  let assigneeId: string | null = null;
  let noFreeAssignee = false;

  if (role) {
    assigneeId = opts.assigneeId || (await pickLeastLoadedForStage(toStatus));
    if (!assigneeId) noFreeAssignee = true;
  }

  const previous = job.engineerId?.toString() || null;
  job.status = toStatus;
  job.engineerId = (assigneeId as any) || null;
  const field = STAGE_ASSIGNEE_FIELD[toStatus];
  if (field && assigneeId) (job as any)[field] = assigneeId;
  if (toStatus === 'completed') job.completedAt = new Date();
  addJobParticipants(job, previous, assigneeId, opts.actorId);
  await job.save();

  const ctx = await handoffContextFromJob(job);
  const link = `/jobs/${job._id}`;
  if (assigneeId) {
    await notifyHandoff(assigneeId, handoffMainStage({ ...ctx, fromStatus, toStatus }), link);
  } else if (noFreeAssignee && role) {
    const issue = `No active ${role.replace(/_/g, ' ')} found — assign one manually`;
    const queue = handoffQueueAlert({ ...ctx, issue });
    await notifyAllAdmins({ title: queue.title, body: queue.body, link });
  }

  await onJobStatusChanged(job, fromStatus, toStatus, opts.actorId || null);
  return { assigneeId, noFreeAssignee };
}

/**
 * Website orders that are paid (or deposit-paid) are confirmed automatically.
 * Manual orders always wait for staff to confirm.
 */
export async function handoffAfterPayment(job: IJob): Promise<{ job: IJob; confirmed: boolean }> {
  if (!isPaymentConfirmed(job.paymentStatus)) return { job, confirmed: false };
  if (job.status !== 'order_received' || job.source !== 'website') return { job, confirmed: false };
  await moveJobToStage(job, 'order_confirmed');
  const ctx = await handoffContextFromJob(job);
  await notifyAdminsJobProgress(ctx, 'Order Confirmed', `/jobs/${job._id}`, [], 'Website payment received');
  return { job, confirmed: true };
}
