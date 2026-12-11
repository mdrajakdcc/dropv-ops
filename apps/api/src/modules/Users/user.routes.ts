import { Router } from 'express';
import { userController } from './user.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { createUserSchema, updateUserSchema, idParamsSchema } from './user.validator';

const router = Router();
router.use(jwtBearerAuth());

router.get('/', requirePermission('users:read', 'users:manage'), asyncHandler(userController.list.bind(userController)));
router.get(
  '/assignees',
  requirePermission(
    'jobs:update',
    'jobs:update_own',
    'jobs:assign',
    'users:read',
    'users:manage'
  ),
  asyncHandler(userController.listAssignees.bind(userController))
);
router.get('/:id', requirePermission('users:read', 'users:manage'), validate(idParamsSchema, 'params'), asyncHandler(userController.getById.bind(userController)));
router.post('/', requirePermission('users:create', 'users:manage'), validate(createUserSchema), asyncHandler(userController.create.bind(userController)));
router.patch('/:id', requirePermission('users:update', 'users:manage'), validate(idParamsSchema, 'params'), validate(updateUserSchema), asyncHandler(userController.update.bind(userController)));
router.delete('/:id', requirePermission('users:delete', 'users:manage'), validate(idParamsSchema, 'params'), asyncHandler(userController.remove.bind(userController)));

export default router;
