import { Router } from 'express';
import { auditController } from './audit.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';

const router = Router();
router.use(jwtBearerAuth(), requirePermission('audit:read'));
router.get('/', asyncHandler(auditController.list.bind(auditController)));
router.get('/:id', asyncHandler(auditController.getById.bind(auditController)));

export default router;
