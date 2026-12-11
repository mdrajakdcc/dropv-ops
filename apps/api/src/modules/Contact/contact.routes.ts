import { Router } from 'express';
import { contactController } from './contact.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { updateContactSchema } from './contact.validator';

const readPerms = ['contact:read', 'contact:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['contact:update', 'contact:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(contactController.get.bind(contactController)));
router.get(
  '/forms',
  requirePermission(...readPerms),
  asyncHandler(contactController.listForms.bind(contactController))
);
router.patch(
  '/',
  requirePermission(...writePerms),
  validate(updateContactSchema),
  asyncHandler(contactController.update.bind(contactController))
);

export default router;
