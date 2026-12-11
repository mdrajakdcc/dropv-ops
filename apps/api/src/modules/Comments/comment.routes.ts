import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Comment } from './comment.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/job/:jobId',
  requirePermission('comments:read'),
  asyncHandler(async (req: Request, res: Response) => {
    const items = await Comment.find({ jobId: req.params.jobId })
      .populate('authorId', 'name email')
      .sort({ createdAt: 1 });
    res.json({ success: true, data: items });
  })
);

router.post(
  '/job/:jobId',
  requirePermission('comments:create'),
  validate(z.object({ body: z.string().min(1) })),
  asyncHandler(async (req: Request, res: Response) => {
    const item = await Comment.create({
      jobId: req.params.jobId,
      body: req.body.body,
      authorId: req.user.id,
    });
    const populated = await Comment.findById(item._id).populate('authorId', 'name email');
    res.status(201).json({ success: true, data: populated });
  })
);

export default router;
