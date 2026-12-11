import { Request, Response } from 'express';
import { Event } from './event.model';
import {
  ensureDefaultEvents,
  nextEventId,
  slugify,
  toWebsiteEvent,
  uniqueSlug,
} from './event.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function duplicateMessage(err: any) {
  const key = Object.keys(err?.keyPattern || {})[0];
  if (key === 'slug') return 'An event with this slug already exists';
  if (key === 'id') return 'An event with this id already exists';
  return 'An event with this value already exists';
}

class EventController {
  async listPublic(_req: Request, res: Response) {
    await ensureDefaultEvents();
    const items = await Event.find({ status: true }).sort({ sort: 1, id: 1 });
    res.json({ success: true, data: items.map(toWebsiteEvent) });
  }

  async getPublic(req: Request, res: Response) {
    await ensureDefaultEvents();
    const item = await Event.findOne({ slug: req.params.slug, status: true });
    if (!item) throw new HttpException(404, 'not_found', 'Event not found');
    res.json({ success: true, data: toWebsiteEvent(item) });
  }

  async list(req: Request, res: Response) {
    await ensureDefaultEvents();
    const filter: Record<string, unknown> = {};
    if (req.query.active === 'true' || req.query.status === 'true') filter.status = true;
    if (req.query.active === 'false' || req.query.status === 'false') filter.status = false;

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ title: rx }, { slug: rx }, { dateLabel: rx }, { description: rx }];
    }

    const items = await Event.find(filter).sort({ sort: 1, id: 1 });
    res.json({ success: true, data: items });
  }

  async create(req: Request, res: Response) {
    try {
      const slug = await uniqueSlug((req.body.slug as string) || (req.body.title as string));
      const id = (req.body.id as number) || (await nextEventId());
      const item = await Event.create({
        ...req.body,
        id,
        slug,
        sort: req.body.sort ?? id,
      });
      await writeAudit({
        req,
        action: 'create',
        resource: 'events',
        resourceId: item._id.toString(),
        after: item.toObject() as any,
      });
      res.status(201).json({ success: true, data: item });
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', duplicateMessage(err));
      }
      throw err;
    }
  }

  async update(req: Request, res: Response) {
    const item = await Event.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Event not found');
    const before = item.toObject();
    const body = { ...req.body };
    if (typeof body.slug === 'string' && body.slug.trim()) {
      body.slug = await uniqueSlug(slugify(body.slug), item._id.toString());
    } else if (typeof body.title === 'string' && body.title.trim() && body.title.trim() !== item.title) {
      body.slug = await uniqueSlug(body.title, item._id.toString());
    }
    Object.assign(item, body);
    try {
      await item.save();
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new HttpException(409, 'duplicate', duplicateMessage(err));
      }
      throw err;
    }
    await writeAudit({
      req,
      action: 'update',
      resource: 'events',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }

  async remove(req: Request, res: Response) {
    const item = await Event.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Event not found');
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'events',
      resourceId: item._id.toString(),
      before: item.toObject() as any,
    });
    res.json({ success: true, message: 'Event deleted' });
  }
}

export const eventController = new EventController();
