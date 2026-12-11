import { Request, Response } from 'express';
import { CatalogItem } from './catalog.model';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';

class CatalogController {
  async list(req: Request, res: Response) {
    const filter: Record<string, unknown> = {};
    if (req.query.kind) filter.kind = req.query.kind;
    if (req.query.active !== 'false') filter.isActive = true;
    const items = await CatalogItem.find(filter).sort({ kind: 1, name: 1 });
    res.json({ success: true, data: items });
  }

  async create(req: Request, res: Response) {
    const item = await CatalogItem.create(req.body);
    await writeAudit({
      req,
      action: 'create',
      resource: 'catalog',
      resourceId: item._id.toString(),
      after: item.toObject() as any,
    });
    res.status(201).json({ success: true, data: item });
  }

  async update(req: Request, res: Response) {
    const item = await CatalogItem.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Catalog item not found');
    const before = item.toObject();
    Object.assign(item, req.body);
    await item.save();
    await writeAudit({
      req,
      action: 'update',
      resource: 'catalog',
      resourceId: item._id.toString(),
      before: before as any,
      after: item.toObject() as any,
    });
    res.json({ success: true, data: item });
  }

  async remove(req: Request, res: Response) {
    const item = await CatalogItem.findById(req.params.id);
    if (!item) throw new HttpException(404, 'not_found', 'Catalog item not found');
    item.isActive = false;
    await item.save();
    await writeAudit({
      req,
      action: 'delete',
      resource: 'catalog',
      resourceId: item._id.toString(),
    });
    res.json({ success: true, message: 'Catalog item deactivated' });
  }
}

export const catalogController = new CatalogController();
