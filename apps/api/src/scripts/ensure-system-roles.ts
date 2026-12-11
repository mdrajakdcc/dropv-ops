/**
 * Idempotent repair for built-in roles (and optionally unassigned box-prep / delivery jobs).
 *
 * Safe for production:
 *   - Never creates, modifies, or deactivates users
 *   - Never overwrites permissions on roles that already exist
 *   - By default only upserts missing ROLE_KEYS documents
 *   - Pass `--adopt` to also assign owners to jobs sitting in an assignee stage
 *     (Mechanical, Hardware, Software, Out for delivery) with nobody assigned
 *     (skips WhatsApp/in-app notify unless `--notify`)
 *
 * Run (prod):
 *   MONGODB_URI=<prod> npm run ensure:system-roles --workspace=@dropv-ops/api
 *   MONGODB_URI=<prod> npm run ensure:system-roles --workspace=@dropv-ops/api -- --adopt
 *   MONGODB_URI=<prod> npm run ensure:system-roles --workspace=@dropv-ops/api -- --adopt --notify
 */
import '../config/env';
import {
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_KEYS,
  ROLE_NAMES,
  STAGE_ASSIGNEE_FIELD,
  actionForMainStage,
  assigneeRoleFor,
  handoffGenericAssign,
  roleLabelForMainStage,
  type JobStatus,
} from '@dropv-ops/shared';
import { connectToDatabase, disconnectFromDatabase } from '../database/mongoose';
import { Role } from '../modules/Roles/role.model';
import { User } from '../modules/Users/user.model';
import { Job } from '../modules/Jobs/job.model';
import { handoffContextFromJob, pickLeastLoadedForStage } from '../modules/Jobs/jobHandoff.service';
import { notifyHandoff } from '../modules/Notifications/notification.service';

const ASSIGNEE_STAGES = Object.keys(STAGE_ASSIGNEE_FIELD) as JobStatus[];

const argv = new Set(process.argv.slice(2));
const ADOPT = argv.has('--adopt');
const NOTIFY = argv.has('--notify');

async function ensureRoles() {
  const created: string[] = [];
  for (const key of ROLE_KEYS) {
    const existing = await Role.findOne({ key }).select('_id');
    if (existing) continue;
    await Role.create({
      key,
      name: ROLE_NAMES[key],
      permissions: DEFAULT_ROLE_PERMISSIONS[key],
      isSystem: true,
      isActive: true,
      description: `System role: ${ROLE_NAMES[key]}`,
    });
    created.push(key);
  }

  if (created.length) {
    console.log(`Created missing roles: ${created.join(', ')}`);
  } else {
    console.log('All built-in roles already exist');
  }
  return created;
}

/** A role with no active members can never be auto-assigned, so call it out loudly. */
async function warnOnEmptyRoles() {
  const keys = Array.from(
    new Set(ASSIGNEE_STAGES.map((stage) => assigneeRoleFor(stage)).filter(Boolean))
  ) as string[];
  for (const key of keys) {
    const role = await Role.findOne({ key }).select('_id');
    if (!role) {
      console.warn(`WARNING: role "${key}" is still missing`);
      continue;
    }
    const count = await User.countDocuments({ roleIds: role._id, deletedAt: null, isActive: true });
    if (!count) {
      console.warn(
        `WARNING: no active user holds the "${key}" role — assign people in Admin → Users before jobs can auto-assign`
      );
    } else {
      console.log(`Role "${key}": ${count} active user(s)`);
    }
  }
}

async function adoptUnassignedJobs() {
  let adopted = 0;
  let total = 0;
  for (const stage of ASSIGNEE_STAGES) {
    const orphans = await Job.find({
      status: stage,
      $or: [{ engineerId: null }, { engineerId: { $exists: false } }],
    });
    total += orphans.length;
    for (const job of orphans) {
      const assigneeId = await pickLeastLoadedForStage(stage);
      if (!assigneeId) continue;
      job.engineerId = assigneeId as any;
      const field = STAGE_ASSIGNEE_FIELD[stage];
      if (field) job.set(field, assigneeId);
      await job.save();

      if (NOTIFY) {
        const ctx = await handoffContextFromJob(job);
        await notifyHandoff(
          assigneeId,
          handoffGenericAssign({
            ...ctx,
            role: roleLabelForMainStage(stage),
            nextAction: actionForMainStage(stage),
          }),
          `/jobs/${job._id}`
        );
      }
      adopted += 1;
    }
  }
  console.log(
    `Unassigned jobs: ${adopted} of ${total} given an owner` + (NOTIFY ? ' (notified)' : ' (silent)')
  );
}

async function main() {
  console.log(
    `ensure:system-roles (adopt=${ADOPT}, notify=${NOTIFY}) against ${
      process.env.MONGODB_URI ? 'MONGODB_URI' : 'default local'
    }`
  );
  await connectToDatabase();
  await ensureRoles();
  await warnOnEmptyRoles();
  if (ADOPT) {
    await adoptUnassignedJobs();
  } else {
    console.log('Skipped job adoption (pass --adopt to assign unassigned box-prep / delivery jobs)');
  }
  await disconnectFromDatabase();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await disconnectFromDatabase();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
