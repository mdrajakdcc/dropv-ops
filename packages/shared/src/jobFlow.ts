import { JOB_STATUSES, JobStatus } from './enums';
import type { RoleKey } from './permissions';

/**
 * Context for computing a job's path. The dropV pipeline is linear with no
 * skipped stages; the type is kept so callers can pass job-specific data later.
 */
export type JobFlowContext = Record<string, never> | Record<string, unknown>;

/** Stage owner for display (who typically drives this stage) */
export type StageOwnerRole = Extract<
  RoleKey,
  | 'sales_manager'
  | 'mechanical_technician'
  | 'hardware_engineer'
  | 'software_engineer'
  | 'delivery_manager'
  | 'driver'
>;

/** Sales / order desk roles (create + confirm orders) */
export const SALES_HANDOFF_ROLE_KEYS: RoleKey[] = ['sales_manager', 'csr'];

/** Roles that work on the box-prep / delivery pipeline */
export const INSTALL_PIPELINE_ROLE_KEYS: RoleKey[] = [
  'admin',
  'mechanical_technician',
  'hardware_engineer',
  'software_engineer',
  'delivery_manager',
  'driver',
];

/** Roles that may confirm a delivery slot on the customer's behalf */
export const SCHEDULE_CONFIRM_ROLE_KEYS: RoleKey[] = [
  'admin',
  'delivery_manager',
  'sales_manager',
  'csr',
];

/** Role required on the assignee when entering a stage (if any) */
export type AssigneeRoleRequirement = Extract<
  RoleKey,
  'mechanical_technician' | 'hardware_engineer' | 'software_engineer' | 'driver'
>;

/** Job field storing who worked each assigned stage */
export const STAGE_ASSIGNEE_FIELD: Partial<Record<JobStatus, string>> = {
  box_mechanical: 'mechanicalAssigneeId',
  box_hardware: 'hardwareAssigneeId',
  box_software: 'softwareAssigneeId',
  out_for_delivery: 'driverId',
};

/**
 * Stages that need a person with a specific role when advancing INTO them.
 * If none is picked, the API assigns the least-loaded user with that role.
 */
export function assigneeRoleFor(toStatus: JobStatus): AssigneeRoleRequirement | null {
  switch (toStatus) {
    case 'box_mechanical':
      return 'mechanical_technician';
    case 'box_hardware':
      return 'hardware_engineer';
    case 'box_software':
      return 'software_engineer';
    case 'out_for_delivery':
      return 'driver';
    default:
      return null;
  }
}

export type CanAdvanceContext = {
  userId: string;
  /** Current job.engineerId (assignee of the current stage) */
  assigneeId?: string | null;
};

function hasAny(roles: readonly string[], keys: readonly string[]) {
  return roles.some((r) => keys.includes(r));
}

function isAssignee(ctx: CanAdvanceContext) {
  return Boolean(ctx.assigneeId && ctx.userId && String(ctx.assigneeId) === String(ctx.userId));
}

/** Whether the user's roles may advance from → to (forward, one step). */
export function canAdvance(
  roles: readonly string[],
  fromStatus: JobStatus,
  toStatus: JobStatus,
  ctx: CanAdvanceContext
): boolean {
  if (roles.includes('admin')) return true;
  if (getNextStatus(fromStatus, {}) !== toStatus) return false;

  switch (fromStatus) {
    case 'order_received':
    case 'order_confirmed':
      return hasAny(roles, SALES_HANDOFF_ROLE_KEYS);
    case 'box_mechanical':
      return roles.includes('mechanical_technician') && isAssignee(ctx);
    case 'box_hardware':
      return roles.includes('hardware_engineer') && isAssignee(ctx);
    case 'box_software':
      return roles.includes('software_engineer') && isAssignee(ctx);
    case 'box_ready':
      return hasAny(roles, SCHEDULE_CONFIRM_ROLE_KEYS);
    case 'delivery_scheduled':
      return roles.includes('delivery_manager');
    case 'out_for_delivery':
      return roles.includes('delivery_manager') || (roles.includes('driver') && isAssignee(ctx));
    case 'delivered':
      // Normally completed automatically when the customer signs
      return roles.includes('delivery_manager');
    default:
      return false;
  }
}

/** Role-only check (no assignee identity). */
export function canRoleRequestStatus(
  roles: readonly string[],
  fromStatus: JobStatus,
  toStatus: JobStatus
): boolean {
  if (roles.includes('admin')) return true;
  if (getNextStatus(fromStatus, {}) !== toStatus) return false;
  const owner = STAGE_ADVANCE_ROLES[fromStatus] || [];
  return hasAny(roles, owner);
}

/** Roles that can move a job forward out of each stage */
export const STAGE_ADVANCE_ROLES: Partial<Record<JobStatus, RoleKey[]>> = {
  order_received: ['sales_manager', 'csr'],
  order_confirmed: ['sales_manager', 'csr'],
  box_mechanical: ['mechanical_technician'],
  box_hardware: ['hardware_engineer'],
  box_software: ['software_engineer'],
  box_ready: ['delivery_manager', 'sales_manager', 'csr'],
  delivery_scheduled: ['delivery_manager'],
  out_for_delivery: ['delivery_manager', 'driver'],
  delivered: ['delivery_manager'],
};

/**
 * Allowed backward moves ("send back") with the roles that may trigger them.
 * - QA failure during box prep returns the box to the previous step.
 * - A failed delivery attempt or reschedule returns the job to Box Ready.
 */
export const SEND_BACK_TARGETS: Partial<Record<JobStatus, JobStatus[]>> = {
  box_hardware: ['box_mechanical'],
  box_software: ['box_hardware', 'box_mechanical'],
  delivery_scheduled: ['box_ready'],
  out_for_delivery: ['box_ready'],
};

export function canSendBack(
  roles: readonly string[],
  fromStatus: JobStatus,
  toStatus: JobStatus,
  ctx: CanAdvanceContext
): boolean {
  const targets = SEND_BACK_TARGETS[fromStatus] || [];
  if (!targets.includes(toStatus)) return false;
  if (roles.includes('admin')) return true;
  if (fromStatus === 'box_hardware') return roles.includes('hardware_engineer') && isAssignee(ctx);
  if (fromStatus === 'box_software') return roles.includes('software_engineer') && isAssignee(ctx);
  if (fromStatus === 'delivery_scheduled') return hasAny(roles, SCHEDULE_CONFIRM_ROLE_KEYS);
  if (fromStatus === 'out_for_delivery') {
    return roles.includes('delivery_manager') || (roles.includes('driver') && isAssignee(ctx));
  }
  return false;
}

/** True when the user is sales/CSR without pipeline/admin roles */
export function isSalesHandoffOnly(roles: readonly string[]): boolean {
  if (hasAny(roles, INSTALL_PIPELINE_ROLE_KEYS)) return false;
  return hasAny(roles, SALES_HANDOFF_ROLE_KEYS);
}

/** No stages are skipped in the dropV pipeline. */
export function isStageSkipped(_status: JobStatus, _ctx: JobFlowContext): boolean {
  return false;
}

export function getSkippedStages(_ctx: JobFlowContext): JobStatus[] {
  return [];
}

export function getEffectivePath(_ctx: JobFlowContext): JobStatus[] {
  return [...JOB_STATUSES];
}

/** The single allowed next stage; null when the job is completed. */
export function getNextStatus(current: JobStatus, _ctx: JobFlowContext): JobStatus | null {
  const idx = JOB_STATUSES.indexOf(current);
  if (idx < 0 || idx >= JOB_STATUSES.length - 1) return null;
  return JOB_STATUSES[idx + 1];
}

/** Keys for the prerequisites that gate moving into a stage */
export const REQUIREMENT_KEYS = [
  'order_details',
  'payment_confirmed',
  'mechanical_checklist',
  'mechanical_photo',
  'hardware_checklist',
  'device_serial',
  'software_checklist',
  'delivery_slot',
  'delivery_proof',
  'legal_signed',
  'assignee',
] as const;

export type RequirementKey = (typeof REQUIREMENT_KEYS)[number];

export type RequirementMeta = {
  label: string;
  /** Where in the job detail UI this requirement is fulfilled */
  tab: 'overview' | 'checklist' | 'files' | 'delivery';
  /** Capability key (web JobCapabilities) needed to act on this requirement */
  capability:
    | 'canMarkPaid'
    | 'canPatchJob'
    | 'canEditChecklist'
    | 'canUpload'
    | 'canSchedule'
    | 'canAdvance';
  /** Role usually responsible, shown as "Waiting on <role>" */
  ownerLabel: string;
};

export const REQUIREMENT_META: Record<RequirementKey, RequirementMeta> = {
  order_details: {
    label: 'Customer phone & delivery address',
    tab: 'overview',
    capability: 'canPatchJob',
    ownerLabel: 'Sales',
  },
  payment_confirmed: {
    label: 'Payment confirmed',
    tab: 'overview',
    capability: 'canMarkPaid',
    ownerLabel: 'Sales',
  },
  mechanical_checklist: {
    label: 'Mechanical checklist',
    tab: 'checklist',
    capability: 'canEditChecklist',
    ownerLabel: 'Mechanical Technician',
  },
  mechanical_photo: {
    label: 'Box photo (mechanical QA)',
    tab: 'files',
    capability: 'canUpload',
    ownerLabel: 'Mechanical Technician',
  },
  hardware_checklist: {
    label: 'Hardware checklist',
    tab: 'checklist',
    capability: 'canEditChecklist',
    ownerLabel: 'Hardware Engineer',
  },
  device_serial: {
    label: 'Box & tablet serials',
    tab: 'overview',
    capability: 'canPatchJob',
    ownerLabel: 'Hardware Engineer',
  },
  software_checklist: {
    label: 'Software checklist',
    tab: 'checklist',
    capability: 'canEditChecklist',
    ownerLabel: 'Software Engineer',
  },
  delivery_slot: {
    label: 'Delivery date & time confirmed',
    tab: 'delivery',
    capability: 'canSchedule',
    ownerLabel: 'Customer / Delivery Manager',
  },
  delivery_proof: {
    label: 'Proof of delivery photo',
    tab: 'files',
    capability: 'canUpload',
    ownerLabel: 'Driver',
  },
  legal_signed: {
    label: 'Customer signature & acknowledgement',
    tab: 'delivery',
    capability: 'canAdvance',
    ownerLabel: 'Customer',
  },
  assignee: {
    label: 'Person assigned',
    tab: 'overview',
    capability: 'canAdvance',
    ownerLabel: 'Manager',
  },
};

export type StageMeta = {
  label: string;
  shortLabel: string;
  description: string;
  owner: StageOwnerRole;
  /** Prerequisites checked when moving INTO this stage */
  requirements: RequirementKey[];
  /** Label shown to customers (emails, public pages) */
  customerLabel: string;
};

export const STAGE_META: Record<JobStatus, StageMeta> = {
  order_received: {
    label: 'Order Received',
    shortLabel: 'Received',
    description: 'New order from the website or entered manually. Review details and confirm.',
    owner: 'sales_manager',
    requirements: [],
    customerLabel: 'Order received',
  },
  order_confirmed: {
    label: 'Order Confirmed',
    shortLabel: 'Confirmed',
    description: 'Order confirmed with the customer. Hand off to box preparation.',
    owner: 'sales_manager',
    requirements: ['order_details'],
    customerLabel: 'Order confirmed',
  },
  box_mechanical: {
    label: 'Mechanical',
    shortLabel: 'Mechanical',
    description:
      'Box structure, lockers, rubber seals, vents, hardware holes, paint and mechanical QA.',
    owner: 'mechanical_technician',
    requirements: [],
    customerLabel: 'Box preparation',
  },
  box_hardware: {
    label: 'Hardware',
    shortLabel: 'Hardware',
    description:
      'Electronics setup, wiring checks, lockers, doors, sensors, scanner, camera, Wi-Fi & antenna.',
    owner: 'hardware_engineer',
    requirements: ['mechanical_checklist', 'mechanical_photo'],
    customerLabel: 'Box preparation',
  },
  box_software: {
    label: 'Software',
    shortLabel: 'Software',
    description: 'App installation, door control via app, parcel detection, OTP and PIN checks.',
    owner: 'software_engineer',
    requirements: ['hardware_checklist', 'device_serial'],
    customerLabel: 'Box preparation',
  },
  box_ready: {
    label: 'Box Ready',
    shortLabel: 'Ready',
    description: 'Box passed all checks. Confirm a delivery date & time with the customer.',
    owner: 'delivery_manager',
    requirements: ['software_checklist'],
    customerLabel: 'Box ready',
  },
  delivery_scheduled: {
    label: 'Delivery Scheduled',
    shortLabel: 'Scheduled',
    description: 'Delivery date & time confirmed by the customer or staff.',
    owner: 'delivery_manager',
    requirements: ['delivery_slot'],
    customerLabel: 'Delivery scheduled',
  },
  out_for_delivery: {
    label: 'Out for Delivery',
    shortLabel: 'Out',
    description: 'Box dispatched with the assigned driver.',
    owner: 'driver',
    requirements: ['payment_confirmed'],
    customerLabel: 'Out for delivery',
  },
  delivered: {
    label: 'Delivered',
    shortLabel: 'Delivered',
    description: 'Box delivered. Waiting for the customer to sign and acknowledge receipt.',
    owner: 'delivery_manager',
    requirements: ['delivery_proof'],
    customerLabel: 'Delivered',
  },
  completed: {
    label: 'Completed',
    shortLabel: 'Completed',
    description: 'Customer signed and acknowledged the delivery.',
    owner: 'delivery_manager',
    requirements: ['legal_signed'],
    customerLabel: 'Completed',
  },
};

/** Steps shown in the customer-facing progress tracker (emails / public pages) */
export const CUSTOMER_TRACKER_STEPS: { label: string; statuses: JobStatus[] }[] = [
  { label: 'Order', statuses: ['order_received', 'order_confirmed'] },
  { label: 'Preparation', statuses: ['box_mechanical', 'box_hardware', 'box_software'] },
  { label: 'Ready', statuses: ['box_ready'] },
  { label: 'Delivery', statuses: ['delivery_scheduled', 'out_for_delivery'] },
  { label: 'Delivered', statuses: ['delivered', 'completed'] },
];

/** Prerequisite keys for a specific forward transition. */
export function getRequirementKeys(
  _from: JobStatus,
  to: JobStatus,
  _ctx: JobFlowContext
): RequirementKey[] {
  const keys: RequirementKey[] = [...STAGE_META[to].requirements];
  if (assigneeRoleFor(to)) keys.push('assignee');
  return keys;
}
