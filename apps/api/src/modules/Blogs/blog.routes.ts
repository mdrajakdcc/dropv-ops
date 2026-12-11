import { Router } from 'express';
import { blogController } from './blog.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { createBlogSchema, updateBlogSchema, idParamsSchema } from './blog.validator';

const readPerms = ['blogs:read', 'blogs:manage', 'products:read', 'products:manage'] as const;
const writePerms = ['blogs:manage', 'products:manage'] as const;

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission(...readPerms), asyncHandler(blogController.list.bind(blogController)));
router.post(
  '/',
  requirePermission('blogs:create', ...writePerms),
  validate(createBlogSchema),
  asyncHandler(blogController.create.bind(blogController))
);
router.patch(
  '/:id',
  requirePermission('blogs:update', ...writePerms),
  validate(idParamsSchema, 'params'),
  validate(updateBlogSchema),
  asyncHandler(blogController.update.bind(blogController))
);
router.delete(
  '/:id',
  requirePermission('blogs:delete', ...writePerms),
  validate(idParamsSchema, 'params'),
  asyncHandler(blogController.remove.bind(blogController))
);

export default router;
