import { Router, Request, Response } from 'express';
import { Notification } from './notification.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/',
  requirePermission('notifications:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const {
      page = '1',
      limit = '20',
      read = 'all',
      q,
      from,
      to,
    } = req.query as Record<string, string>;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));
    const skip = (pageNum - 1) * limitNum;

    const filter: Record<string, unknown> = { userId: req.user.id };

    if (read === 'true') filter.read = true;
    else if (read === 'false') filter.read = false;

    if (q?.trim()) {
      const escaped = q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ title: regex }, { body: regex }];
    }

    if (from || to) {
      const createdAt: Record<string, Date> = {};
      if (from) {
        const d = new Date(from);
        if (!Number.isNaN(d.getTime())) createdAt.$gte = d;
      }
      if (to) {
        const d = new Date(to);
        if (!Number.isNaN(d.getTime())) {
          // Inclusive end-of-day when date-only (YYYY-MM-DD)
          if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
            d.setHours(23, 59, 59, 999);
          }
          createdAt.$lte = d;
        }
      }
      if (Object.keys(createdAt).length) filter.createdAt = createdAt;
    }

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limitNum),
      Notification.countDocuments(filter),
      Notification.countDocuments({ userId: req.user.id, read: false }),
    ]);

    res.json({
      success: true,
      data: { items, total, page: pageNum, limit: limitNum, unreadCount },
    });
  })
);

router.post(
  '/:id/read',
  requirePermission('notifications:read'),
  asyncHandler(async (req: Request, res: Response) => {
    await Notification.updateOne({ _id: req.params.id, userId: req.user.id }, { read: true });
    res.json({ success: true });
  })
);

router.post(
  '/read-all',
  requirePermission('notifications:read'),
  asyncHandler(async (req: Request, res: Response) => {
    await Notification.updateMany({ userId: req.user.id, read: false }, { read: true });
    res.json({ success: true });
  })
);

export default router;
