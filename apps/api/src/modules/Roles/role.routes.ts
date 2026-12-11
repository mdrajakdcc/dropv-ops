import { Router } from 'express';
import { roleController } from './role.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { createRoleSchema, updateRoleSchema, idParamsSchema } from './role.validator';

const router = Router();
router.use(jwtBearerAuth());

router.get('/catalog/permissions', requirePermission('roles:manage', 'roles:read'), asyncHandler(roleController.catalog.bind(roleController)));
router.get('/', requirePermission('roles:manage', 'roles:read'), asyncHandler(roleController.list.bind(roleController)));
router.get('/:id', requirePermission('roles:manage', 'roles:read'), validate(idParamsSchema, 'params'), asyncHandler(roleController.getById.bind(roleController)));
router.post('/', requirePermission('roles:manage', 'roles:create'), validate(createRoleSchema), asyncHandler(roleController.create.bind(roleController)));
router.patch('/:id', requirePermission('roles:manage', 'roles:update'), validate(idParamsSchema, 'params'), validate(updateRoleSchema), asyncHandler(roleController.update.bind(roleController)));
router.delete('/:id', requirePermission('roles:manage', 'roles:delete'), validate(idParamsSchema, 'params'), asyncHandler(roleController.remove.bind(roleController)));

export default router;
