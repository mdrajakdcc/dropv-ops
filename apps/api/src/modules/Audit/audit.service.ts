import { Request } from 'express';
import { AuditLog } from './audit.model';

export async function writeAudit(opts: {
  req?: Request;
  actorId?: string | null;
  action: string;
  resource: string;
  resourceId?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await AuditLog.create({
      actorId: opts.actorId || opts.req?.user?.id || null,
      action: opts.action,
      resource: opts.resource,
      resourceId: opts.resourceId,
      before: opts.before ?? null,
      after: opts.after ?? null,
      meta: opts.meta ?? {},
      ip: opts.req?.ip,
    });
  } catch {
    // never block business flow on audit failure
  }
}
