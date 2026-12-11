import { Request, Response } from 'express';
import { AuditLog } from './audit.model';
import { HttpException } from '../../core/error-handlers/httpException';

class AuditController {
  async list(req: Request, res: Response) {
    const { resource, resourceId, page = '1', limit = '50' } = req.query as Record<string, string>;
    const filter: Record<string, unknown> = {};
    if (resource) filter.resource = resource;
    if (resourceId) filter.resourceId = resourceId;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, parseInt(limit, 10) || 50);
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      AuditLog.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum).populate('actorId', 'name email'),
      AuditLog.countDocuments(filter),
    ]);

    res.json({ success: true, data: { items, total, page: pageNum, limit: limitNum } });
  }

  async getById(req: Request, res: Response) {
    const item = await AuditLog.findById(req.params.id).populate('actorId', 'name email');
    if (!item) throw new HttpException(404, 'not_found', 'Audit log not found');
    res.json({ success: true, data: item });
  }
}

export const auditController = new AuditController();
