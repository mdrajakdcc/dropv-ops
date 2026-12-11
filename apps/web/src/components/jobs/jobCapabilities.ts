import { AuthUser, can } from '../../api';
import { SCHEDULE_CONFIRM_ROLE_KEYS, isSalesHandoffOnly, type JobStatus } from '@dropv-ops/shared';

export type JobListScope = 'all' | 'pending' | 'mine' | 'closed' | 'queue' | 'passed';
/** dropV has a single linear pipeline — kept as a type for older call sites */
export type JobBoardMode = 'main';

export type JobCapabilities = {
  /** Claim an unassigned job in your own stage */
  canClaim: boolean;
  canClaimQueue: boolean;
  canMarkPaid: boolean;
  canAssign: boolean;
  canAdvance: boolean;
  canPatchJob: boolean;
  canEditChecklist: boolean;
  canUpload: boolean;
  canComment: boolean;
  canProvision: boolean;
  /** Propose delivery slots / confirm on the customer's behalf */
  canSchedule: boolean;
  /** Update delivery progress (dispatched / in transit) */
  canUpdateDelivery: boolean;
  /** Send a job back (box prep rework, failed delivery) */
  canSendBack: boolean;
  /** Create manual orders */
  canCreateOrder: boolean;
  canSeeOpsStats: boolean;
  canFilterPayment: boolean;
  canFilterEngineer: boolean;
  listScopes: JobListScope[];
  defaultScope: JobListScope;
  boardMode: JobBoardMode;
  /** When set, the board / status filter shows only these stages */
  boardStatuses: JobStatus[] | null;
  /** Sales / CSR: drive order intake + payment, observe the rest */
  salesHandoffOnly: boolean;
  canViewOverview: boolean;
  canViewDelivery: boolean;
  canViewChecklist: boolean;
  canViewFiles: boolean;
  canViewComments: boolean;
  canViewEmails: boolean;
  canViewAudit: boolean;
  canDeleteUpload: boolean;
  canDeleteComment: boolean;
};

/** Stages each operational role works in (board / filter defaults) */
const ROLE_BOARD: Partial<Record<string, JobStatus[]>> = {
  mechanical_technician: ['box_mechanical'],
  hardware_engineer: ['box_hardware'],
  software_engineer: ['box_software'],
  driver: ['delivery_scheduled', 'out_for_delivery'],
  delivery_manager: ['box_ready', 'delivery_scheduled', 'out_for_delivery', 'delivered'],
};

const CLAIM_ROLES = ['mechanical_technician', 'hardware_engineer', 'software_engineer', 'driver'];

export function jobCapabilities(user: AuthUser | null): JobCapabilities {
  const roles = user?.roles || [];
  const isAdmin = roles.includes('admin');
  const salesHandoffOnly = isSalesHandoffOnly(roles);
  const canClaim =
    !isAdmin &&
    roles.some((r) => CLAIM_ROLES.includes(r)) &&
    can(user, 'jobs:update_own', 'jobs:update');
  const canAssign = can(user, 'jobs:assign');
  const canAdvance = can(user, 'jobs:update', 'jobs:update_own');
  const canMarkPaid = can(user, 'jobs:update', 'integrations:manage');
  const canSeeOpsStats = can(user, 'jobs:read', 'jobs:assign', 'jobs:update');
  const canSchedule =
    isAdmin || roles.some((r) => (SCHEDULE_CONFIRM_ROLE_KEYS as readonly string[]).includes(r));

  let boardStatuses: JobStatus[] | null = null;
  if (!isAdmin && !salesHandoffOnly) {
    const merged = new Set<JobStatus>();
    for (const r of roles) for (const s of ROLE_BOARD[r] || []) merged.add(s);
    if (merged.size) boardStatuses = [...merged];
  }

  return {
    canClaim,
    canClaimQueue: canClaim || canAssign,
    canMarkPaid,
    canAssign,
    canAdvance,
    canPatchJob: can(user, 'jobs:update', 'jobs:update_own'),
    canEditChecklist: can(user, 'checklists:update', 'checklists:update_own'),
    canUpload: can(user, 'uploads:create'),
    canComment: can(user, 'comments:create'),
    canProvision: can(user, 'integrations:manage', 'jobs:update') && !salesHandoffOnly,
    canSchedule,
    canUpdateDelivery: isAdmin || roles.includes('delivery_manager') || roles.includes('driver'),
    canSendBack: canAdvance && !salesHandoffOnly,
    canCreateOrder: can(user, 'jobs:create'),
    canSeeOpsStats,
    canFilterPayment: canMarkPaid || canSeeOpsStats,
    canFilterEngineer: canAssign || canSeeOpsStats,
    listScopes: isAdmin ? ['all', 'pending', 'closed'] : ['all', 'pending', 'passed', 'closed'],
    defaultScope: 'all',
    boardMode: 'main',
    boardStatuses,
    salesHandoffOnly,
    canViewOverview: can(user, 'jobs:read', 'jobs:read_own'),
    canViewDelivery: can(user, 'jobs:read', 'jobs:read_own'),
    canViewChecklist: can(user, 'checklists:read', 'checklists:update', 'checklists:update_own'),
    canViewFiles: can(user, 'uploads:read', 'uploads:create'),
    canViewComments: can(user, 'comments:read', 'comments:create'),
    canViewEmails: can(user, 'jobs:read', 'jobs:read_own'),
    canViewAudit: can(user, 'audit:read'),
    canDeleteUpload: can(user, 'uploads:delete', 'uploads:manage'),
    canDeleteComment: can(user, 'comments:delete', 'comments:manage'),
  };
}

export function scopeLabel(scope: JobListScope): string {
  switch (scope) {
    case 'all':
      return 'All orders';
    case 'pending':
    case 'mine':
      return 'Pending';
    case 'closed':
      return 'Completed';
    case 'passed':
      return 'Passed through me';
    case 'queue':
      return 'Claim queue';
    default:
      return scope;
  }
}
