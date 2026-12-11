import { Router, Request, Response } from 'express';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { Job } from '../Jobs/job.model';
import { HttpException } from '../../core/error-handlers/httpException';

const router = Router();

/** Public survey form URL for a job (staff still needs auth to record score via jobs) */
router.get(
  '/job/:jobId/link',
  jwtBearerAuth(),
  requirePermission('surveys:read', 'jobs:read', 'jobs:read_own'),
  asyncHandler(async (req: Request, res: Response) => {
    const job = await Job.findById(req.params.jobId);
    if (!job) throw new HttpException(404, 'not_found', 'Job not found');
    const formUrl = job.survey?.formUrl || process.env.SURVEY_FORM_URL || '';
    const whatsappText = encodeURIComponent(
      `Hi, please complete your dropV install survey: ${formUrl}`
    );
    res.json({
      success: true,
      data: {
        formUrl,
        whatsappShareUrl: `https://wa.me/?text=${whatsappText}`,
        completed: job.survey?.completed || false,
        score: job.survey?.score,
      },
    });
  })
);

export default router;
