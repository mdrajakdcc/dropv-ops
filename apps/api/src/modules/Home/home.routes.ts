import { Router } from 'express';
import { homeController } from './home.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { updateHomeSchema } from './home.validator';

const readPerms = ['home:read', 'home:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['home:update', 'home:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(homeController.get.bind(homeController)));
router.patch(
  '/',
  requirePermission(...writePerms),
  validate(updateHomeSchema),
  asyncHandler(homeController.update.bind(homeController))
);

export default router;
