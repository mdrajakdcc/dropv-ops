/**
 * dropV Ops — team WhatsApp / in-app handoff copy.
 *
 * Rule: when a step completes, the *next* role gets a clear message with
 * job, customer, product, what finished, and what to do next.
 *
 * AiSensy / Meta Utility template (English) — create exactly one:
 *
 * ops_team_next_step
 *   Body:
 *   🔔 *dropV Ops — Action Required*
 *
 *   📋 *Job:* {{1}}
 *   👤 *Customer:* {{2}}
 *   📦 *Product:* {{3}}
 *
 *   ✅ *Completed:* {{4}}
 *   👨‍💻 *Your Role:* {{5}}
 *   📋 *Next Step:* {{6}}
 *
 *   Please open the job to continue in Ops.
 *
 * Params: job, customer, product, completed, role, next step (no URL variable).
 * In-app notifications still include the Ops job deep-link.
 */

import { STAGE_META } from './jobFlow';
import type { JobStatus } from './enums';

export type HandoffNotifyPayload = {
  /** In-app notification title */
  title: string;
  /** In-app + WhatsApp body */
  body: string;
  /** Meta / AiSensy template */
  templateName: 'ops_team_next_step';
  /** Ordered {{1}}…{{6}}: job, customer, product, completed, role, next step */
  templateParams: string[];
};

/** Shared job identity for every handoff message */
export type HandoffContext = {
  jobNumber: string;
  customerName?: string | null;
  /** e.g. "dropV Max · RAL9005 / RAL9016 · matt" */
  product?: string | null;
};

export function productLabelFromJob(opts: {
  boxTypeCode?: string | null;
  boxColorRal?: string | null;
  doorColorRal?: string | null;
  paintType?: string | null;
}): string {
  const box = String(opts.boxTypeCode || '').trim() || 'dropV box';
  const colours = [opts.boxColorRal, opts.doorColorRal]
    .map((c) => String(c || '').trim())
    .filter(Boolean)
    .join(' / ');
  const finish = String(opts.paintType || '').trim();
  return [box, colours || null, finish || null].filter(Boolean).join(' · ');
}

function clip(s: string, max = 120): string {
  const t = String(s || '').trim().replace(/\s+/g, ' ');
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
}

function customerOf(ctx: HandoffContext): string {
  return clip(ctx.customerName || 'Customer', 60);
}

function productOf(ctx: HandoffContext): string {
  return clip(ctx.product || 'dropV box', 80);
}

function nextStepParams(
  ctx: HandoffContext,
  completed: string,
  role: string,
  next: string
): string[] {
  return [
    clip(ctx.jobNumber, 40),
    customerOf(ctx),
    productOf(ctx),
    clip(completed, 60),
    clip(role, 40),
    clip(next, 120),
  ];
}

function nextStepBody(
  ctx: HandoffContext,
  completed: string,
  role: string,
  next: string
): string {
  return [
    `${ctx.jobNumber} · ${customerOf(ctx)}`,
    productOf(ctx),
    `${completed} done → ${role}: ${next}`,
  ].join('\n');
}

/** What is still pending on this job (for WhatsApp / in-app Next Step). */
export function pendingNextStep(opts: { jobStatus?: string | null }): { role: string; next: string } {
  const status = String(opts.jobStatus || '') as JobStatus;
  if (!STAGE_META[status]) return { role: 'Ops', next: 'Open the job in Ops' };
  return { role: roleLabelForMainStage(status), next: `Pending: ${actionForMainStage(status)}` };
}

/** What the owner should do *now that they are on* this stage */
export function actionForMainStage(status: JobStatus): string {
  switch (status) {
    case 'order_received':
      return 'Review the order details and confirm the order with the customer';
    case 'order_confirmed':
      return 'Hand off to box preparation (Mechanical)';
    case 'box_mechanical':
      return 'Complete the Mechanical checklist + box photo, then advance to Hardware';
    case 'box_hardware':
      return 'Complete the Hardware checklist + box/tablet serials, then advance to Software';
    case 'box_software':
      return 'Complete the Software checklist, then mark the box ready';
    case 'box_ready':
      return 'Confirm a delivery date & time with the customer';
    case 'delivery_scheduled':
      return 'Assign a driver and dispatch on the confirmed date';
    case 'out_for_delivery':
      return 'Deliver the box, upload proof of delivery, then mark Delivered';
    case 'delivered':
      return 'Waiting for the customer to sign the delivery acknowledgement';
    case 'completed':
      return 'Order complete — no further action';
    default:
      return 'Open the job in Ops and continue';
  }
}

export function roleLabelForMainStage(status: JobStatus): string {
  switch (STAGE_META[status]?.owner) {
    case 'sales_manager':
      return 'Sales';
    case 'mechanical_technician':
      return 'Mechanical Technician';
    case 'hardware_engineer':
      return 'Hardware Engineer';
    case 'software_engineer':
      return 'Software Engineer';
    case 'delivery_manager':
      return 'Delivery Manager';
    case 'driver':
      return 'Driver';
    default:
      return 'Ops';
  }
}

/** Main pipeline: stage A finished → notify owner of stage B */
export function handoffMainStage(
  opts: HandoffContext & { fromStatus: JobStatus; toStatus: JobStatus }
): HandoffNotifyPayload {
  const completed = STAGE_META[opts.fromStatus]?.label || opts.fromStatus;
  const role = roleLabelForMainStage(opts.toStatus);
  const next = actionForMainStage(opts.toStatus);
  const toLabel = STAGE_META[opts.toStatus]?.label || opts.toStatus;
  return {
    title: `${toLabel} — your turn`,
    body: nextStepBody(opts, completed, role, next),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, next),
  };
}

/** Job sent back to an earlier step (QA failure / failed delivery) */
export function handoffSentBack(
  opts: HandoffContext & { fromStatus: JobStatus; toStatus: JobStatus; reason?: string | null }
): HandoffNotifyPayload {
  const completed = `Sent back from ${STAGE_META[opts.fromStatus]?.label || opts.fromStatus}`;
  const role = roleLabelForMainStage(opts.toStatus);
  const reason = String(opts.reason || '').trim();
  const next = reason
    ? `Fix: ${reason}`
    : actionForMainStage(opts.toStatus);
  return {
    title: `${STAGE_META[opts.toStatus]?.label || opts.toStatus} — sent back`,
    body: nextStepBody(opts, completed, role, next),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, next),
  };
}

/** Job completed → sales owner */
export function handoffJobClosed(opts: HandoffContext): HandoffNotifyPayload {
  const completed = 'Customer signed';
  const role = 'Sales';
  const next = 'Order completed — follow up with the customer if needed';
  return {
    title: 'Order completed',
    body: nextStepBody(opts, completed, role, next),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, next),
  };
}

/** Manual / generic assignment */
export function handoffGenericAssign(
  opts: HandoffContext & { role: string; nextAction: string; completed?: string }
): HandoffNotifyPayload {
  const completed = opts.completed || 'Assignment';
  return {
    title: `${opts.role} — your turn`,
    body: nextStepBody(opts, completed, opts.role, opts.nextAction),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, opts.role, opts.nextAction),
  };
}

/** Nobody free to take the next step — in-app wording */
export function handoffQueueAlert(opts: HandoffContext & { issue: string }): HandoffNotifyPayload {
  const completed = 'Needs assignment';
  const role = 'Admin';
  return {
    title: 'Needs assignment',
    body: nextStepBody(opts, completed, role, opts.issue),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, opts.issue),
  };
}

/** Admin tracking message — which step the job reached */
export function handoffAdminJobStep(
  opts: HandoffContext & { stageLabel: string; completed?: string; next?: string }
): HandoffNotifyPayload {
  const completed = opts.completed || 'Job update';
  const role = 'Admin';
  const next = String(opts.next || '').trim() || `${opts.stageLabel} — open Ops to continue`;
  return {
    title: `${opts.stageLabel} — job update`,
    body: nextStepBody(opts, completed, role, next),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, next),
  };
}

/** New website order → CSR + Admin */
export function handoffWebsiteOrder(
  opts: HandoffContext & { paymentStatus: string; amountLabel?: string }
): HandoffNotifyPayload {
  const completed = 'Website order created';
  const role = 'CSR / Admin';
  const next = `Review and confirm the order · payment ${opts.paymentStatus}${
    opts.amountLabel ? ` · ${opts.amountLabel}` : ''
  }`;
  return {
    title: 'Website order — review',
    body: nextStepBody(opts, completed, role, next),
    templateName: 'ops_team_next_step',
    templateParams: nextStepParams(opts, completed, role, next),
  };
}
