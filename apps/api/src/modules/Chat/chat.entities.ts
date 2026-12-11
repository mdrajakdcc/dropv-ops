import type { Request } from 'express';
import { Job } from '../Jobs/job.model';
import { Lead } from '../Leads/lead.model';
import { Customer } from '../Customers/customer.model';
import { Ticket } from '../Tickets/ticket.model';
import { User } from '../Users/user.model';
import { CatalogItem } from '../Catalog/catalog.model';
import { hasPermission } from '../../core/middlewares/requirePermission';
import { getManagedUserIds } from '../Users/user.hierarchy';
import type { IChatEntity } from './chat.model';

const LIMIT = 12;

function escapeRegex(q: string) {
  return q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function jobScope(req: Request): Record<string, unknown> | null {
  if (hasPermission(req, 'jobs:read', 'jobs:assign', 'jobs:approve', 'jobs:update')) {
    return {};
  }
  if (!hasPermission(req, 'jobs:read_own')) return null;
  const uid = req.user.id;
  return {
    $or: [
      { engineerId: uid },
      { labourIds: uid },
      { salesOwnerId: uid },
      { createdBy: uid },
      { paintAssigneeId: uid },
      { softwareAssigneeId: uid },
      { softwareAssemblyAssigneeId: uid },
      { fieldEngineerId: uid },
      { participantIds: uid },
    ],
  };
}

export async function searchJobs(req: Request, q: string): Promise<IChatEntity[]> {
  const scope = jobScope(req);
  if (scope === null) return [];
  const filter: Record<string, unknown> = { ...scope };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.$and = [
      ...(filter.$and ? (filter.$and as object[]) : []),
      {
        $or: [
          { jobNumber: regex },
          { deviceSerial: regex },
          { inventorySerial: regex },
          { reservedUnitBarcode: regex },
          { boxTypeCode: regex },
        ],
      },
    ];
  }
  const items = await Job.find(filter)
    .populate('customerId', 'name')
    .select('jobNumber status boxTypeCode deviceSerial inventorySerial reservedUnitBarcode customerId')
    .sort({ updatedAt: -1 })
    .limit(LIMIT);
  return items.map((job) => {
    const customer = job.customerId as unknown as { name?: string } | null;
    const serial = job.deviceSerial || job.inventorySerial || job.reservedUnitBarcode || '';
    return {
      kind: 'job' as const,
      id: job._id.toString(),
      label: job.jobNumber,
      subtitle: [customer?.name, job.status, serial].filter(Boolean).join(' · '),
      href: `/jobs/${job._id}`,
      extra: { status: job.status, boxTypeCode: job.boxTypeCode, serial },
    };
  });
}

export async function searchLeads(req: Request, q: string): Promise<IChatEntity[]> {
  if (!hasPermission(req, 'leads:read', 'leads:read_own')) return [];
  const filter: Record<string, unknown> = {};
  if (!hasPermission(req, 'leads:read')) {
    filter.$or = [{ ownerId: req.user.id }, { createdBy: req.user.id }];
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    const text = { $or: [{ name: regex }, { phone: regex }, { email: regex }] };
    filter.$and = [...(filter.$or ? [{ $or: filter.$or }] : []), text];
    delete filter.$or;
  }
  const items = await Lead.find(filter).select('name stage phone city').sort({ updatedAt: -1 }).limit(LIMIT);
  return items.map((lead) => ({
    kind: 'lead' as const,
    id: lead._id.toString(),
    label: lead.name,
    subtitle: [lead.stage, lead.phone, lead.city].filter(Boolean).join(' · '),
    href: `/leads/${lead._id}`,
    extra: { stage: lead.stage },
  }));
}

export async function searchCustomers(req: Request, q: string): Promise<IChatEntity[]> {
  if (!hasPermission(req, 'customers:read', 'customers:read_own')) return [];
  const filter: Record<string, unknown> = { anonymizedAt: null };
  if (!hasPermission(req, 'customers:read')) {
    filter.createdBy = req.user.id;
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: regex }, { phone: regex }, { email: regex }, { city: regex }];
  }
  const items = await Customer.find(filter).select('name phone city type').sort({ updatedAt: -1 }).limit(LIMIT);
  return items.map((c) => ({
    kind: 'customer' as const,
    id: c._id.toString(),
    label: c.name,
    subtitle: [c.phone, c.city].filter(Boolean).join(' · '),
    href: '',
    extra: { phone: c.phone, city: c.city, type: c.type },
  }));
}

export async function searchTickets(req: Request, q: string): Promise<IChatEntity[]> {
  if (!hasPermission(req, 'tickets:read', 'tickets:manage')) return [];
  const filter: Record<string, unknown> = {};
  const isAdmin = (req.user.roles || []).includes('admin');
  if (!isAdmin) {
    if (hasPermission(req, 'tickets:manage', 'jobs:approve')) {
      const team = await getManagedUserIds(req.user.id);
      filter.$or = [{ createdBy: { $in: team } }, { assigneeId: { $in: team } }];
    } else {
      filter.$or = [{ createdBy: req.user.id }, { assigneeId: req.user.id }];
    }
  }
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    const text = { title: regex };
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, text];
      delete filter.$or;
    } else {
      Object.assign(filter, text);
    }
  }
  const items = await Ticket.find(filter).select('title status').sort({ updatedAt: -1 }).limit(LIMIT);
  return items.map((t) => ({
    kind: 'ticket' as const,
    id: t._id.toString(),
    label: t.title,
    subtitle: t.status,
    href: '/tickets',
    extra: { status: t.status },
  }));
}

export async function searchUsers(_req: Request, q: string): Promise<IChatEntity[]> {
  const filter: Record<string, unknown> = { deletedAt: null, isActive: true };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }
  const items = await User.find(filter).select('name email').sort({ name: 1 }).limit(LIMIT);
  return items.map((u) => ({
    kind: 'user' as const,
    id: u._id.toString(),
    label: u.name,
    subtitle: u.email,
    href: '',
    extra: { email: u.email },
  }));
}

export async function searchBoxes(req: Request, q: string): Promise<IChatEntity[]> {
  const results: IChatEntity[] = [];

  const jobs = await searchJobs(req, q);
  for (const job of jobs) {
    results.push({
      ...job,
      subtitle: job.subtitle ? `Job · ${job.subtitle}` : 'Job',
    });
  }

  const catalogFilter: Record<string, unknown> = { kind: 'box_type', isActive: true };
  if (q) {
    const regex = new RegExp(escapeRegex(q), 'i');
    catalogFilter.$or = [{ code: regex }, { name: regex }];
  }
  const types = await CatalogItem.find(catalogFilter).select('code name').sort({ name: 1 }).limit(8);
  for (const item of types) {
    results.push({
      kind: 'box_type',
      id: item._id.toString(),
      label: item.name,
      subtitle: `Box type · ${item.code}`,
      href: '/products',
      extra: { code: item.code },
    });
  }

  return results.slice(0, LIMIT);
}

export async function searchEntities(req: Request, type: string, q: string): Promise<IChatEntity[]> {
  switch (type) {
    case 'job':
      return searchJobs(req, q);
    case 'lead':
      return searchLeads(req, q);
    case 'customer':
      return searchCustomers(req, q);
    case 'box':
      return searchBoxes(req, q);
    case 'ticket':
      return searchTickets(req, q);
    case 'user':
      return searchUsers(req, q);
    default:
      return [];
  }
}
