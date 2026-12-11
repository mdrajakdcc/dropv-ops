import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Checklist } from './checklist.model';
import { Job } from '../Jobs/job.model';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { writeAudit } from '../Audit/audit.service';
import { ensureChecklists } from '../Jobs/job.rules';
import { CHECKLIST_LABELS, CHECKLIST_STAGE, STAGE_META, assigneeRoleFor } from '@dropv-ops/shared';

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/job/:jobId',
  requirePermission('checklists:read', 'checklists:update', 'checklists:update_own'),
  asyncHandler(async (req: Request, res: Response) => {
    await ensureChecklists(req.params.jobId);
    const items = await Checklist.find({ jobId: req.params.jobId });
    res.json({ success: true, data: items });
  })
);

router.patch(
  '/:id/items',
  requirePermission('checklists:update', 'checklists:update_own'),
  validate(
    z.object({
      items: z.array(
        z.object({
          label: z.string(),
          done: z.boolean(),
        })
      ),
    })
  ),
  asyncHandler(async (req: Request, res: Response) => {
    const checklist = await Checklist.findById(req.params.id);
    if (!checklist) throw new HttpException(404, 'not_found', 'Checklist not found');

    const roles = req.user.roles || [];
    const isAdmin = roles.includes('admin');

    // Each box-prep checklist is editable only by the assigned person, during its own stage
    if (!isAdmin) {
      const job = await Job.findById(checklist.jobId).select('status engineerId');
      if (!job) throw new HttpException(404, 'not_found', 'Job not found');
      const stage = CHECKLIST_STAGE[checklist.type];
      const label = CHECKLIST_LABELS[checklist.type];
      if (job.status !== stage) {
        throw new HttpException(
          400,
          'wrong_stage',
          `The ${label} checklist can only be edited while the job is in ${STAGE_META[stage].label}`
        );
      }
      const role = assigneeRoleFor(stage);
      if (!role || !roles.includes(role) || job.engineerId?.toString() !== req.user.id) {
        throw new HttpException(
          403,
          'checklist_restricted',
          `Only the assigned ${(role || 'person').replace(/_/g, ' ')} (or Admin) can update the ${label} checklist`
        );
      }
    }

    const known = new Set(checklist.items.map((p) => p.label));
    if (req.body.items.some((i: { label: string }) => !known.has(i.label))) {
      throw new HttpException(400, 'unknown_item', 'Checklist items do not match this checklist');
    }
    checklist.items = req.body.items.map((i: { label: string; done: boolean }) => {
      const prev = checklist.items.find((p) => p.label === i.label);
      return {
        label: i.label,
        done: i.done,
        doneAt: i.done ? prev?.doneAt || new Date() : undefined,
        doneBy: i.done ? prev?.doneBy || (req.user.id as any) : undefined,
      };
    });
    checklist.completed = checklist.items.every((i) => i.done);
    checklist.completedAt = checklist.completed ? new Date() : undefined;
    checklist.completedBy = checklist.completed ? (req.user.id as any) : null;
    await checklist.save();

    await writeAudit({
      req,
      action: 'update',
      resource: 'checklists',
      resourceId: checklist._id.toString(),
      after: { type: checklist.type, completed: checklist.completed },
    });
    res.json({ success: true, data: checklist });
  })
);

export default router;
