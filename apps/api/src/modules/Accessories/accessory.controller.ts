import { Request, Response } from 'express';
import { Accessory } from './accessory.model';
import { nextAccessoryId, slugify, toWebsiteAccessory, uniqueSlug } from './accessory.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function duplicateMessage(err: any) {
  const key = Object.keys(err?.keyPattern || {})[0];
  if (key === 'slug') return 'An accessory with this slug already exists';
  if (key === 'id') return 'An accessory with this id already exists';
  return 'An accessory with this value already exists';
}

class AccessoryController {
  async listPublic(_req: Request, res: Response) {
    const items = await Accessory.find({ status: true }).sort({ id: 1, name: 1 });
    res.json({ success: true, data: items.map(toWebsiteAccessory) });
  }

  async getPublic(req: Request, res: Response) {
    const item = await Accessory.findOne({ slug: req.params.slug });
    if (!item) throw new HttpException(404, 'not_found', 'Accessory not found');
    res.json({ success: true, data: toWebsiteAccessory(item) });
  }

  async list(req: Request, res: Response) {
    const filter: Record<string, unknown> = {};
    if (req.query.active === 'true' || req.query.status === 'true') filter.status = true;
    if (req.query.active === 'false' || req.query.status === 'false') filter.status = false;

    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      const rx = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: rx }, { slug: rx }, { description: rx }];
    }

    const items = await Accessory.find(filter).sort({ id: 1, name: 1 });
    res.json({ success: true, data: items });
  }

  async create(req: Request, res: Response) {
    try {
      const slug = await uniqueSlug(req.body.slug || req.body.name);
      const id = req.body.id || (await nextAccessoryId());
      const item = await Accessory.create({
        ...req.body,
        id,
        slug,
      });
      await writeAudit({
        req,
        action: 'create',
        resource: 'accessories',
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
    const item = await Accessory.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Accessory not found');
    const before = item.toObject();
    const body = { ...req.body };
    if (typeof body.slug === 'string' && body.slug.trim()) {
      body.slug = await uniqueSlug(slugify(body.slug), item._id.toString());
    } else if (typeof body.name === 'string' && body.name.trim() && body.name.trim() !== item.name) {
      body.slug = await uniqueSlug(body.name, item._id.toString());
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
      resource: 'accessories',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }

  async remove(req: Request, res: Response) {
    const item = await Accessory.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Accessory not found');
    await item.deleteOne();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'accessories',
      resourceId: item._id.toString(),
      before: item.toObject() as any,
    });
    res.json({ success: true, message: 'Accessory deleted' });
  }
}

export const accessoryController = new AccessoryController();
