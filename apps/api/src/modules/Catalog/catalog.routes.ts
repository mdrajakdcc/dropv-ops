import { Router } from 'express';
import { catalogController } from './catalog.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { CatalogItem } from './catalog.model';
import { createCatalogSchema, updateCatalogSchema, idParamsSchema } from './catalog.validator';

const router = Router();
router.use(jwtBearerAuth());

/** RAL colours for pickers/labels (leads, jobs, reports) — served from the Ops catalog. */
router.get(
  '/ral-colors',
  requirePermission(
    'leads:create',
    'leads:update',
    'leads:update_own',
    'leads:read',
    'leads:read_own',
    'catalog:read',
    'catalog:manage',
    'jobs:read',
    'jobs:read_own',
    'jobs:export',
    'dashboard:read',
    'dashboard:export'
  ),
  asyncHandler(async (_req, res) => {
    const rows = await CatalogItem.find({ kind: 'ral_color', isActive: true })
      .select('code name hex')
      .sort({ code: 1 })
      .lean();
    res.json({
      success: true,
      data: rows.map((r) => ({ code: r.code, name: r.name, hex: r.hex, kind: 'ral_color' })),
    });
  })
);

router.get('/', requirePermission('catalog:read', 'catalog:manage'), asyncHandler(catalogController.list.bind(catalogController)));
router.post('/', requirePermission('catalog:create', 'catalog:manage'), validate(createCatalogSchema), asyncHandler(catalogController.create.bind(catalogController)));
router.patch('/:id', requirePermission('catalog:update', 'catalog:manage'), validate(idParamsSchema, 'params'), validate(updateCatalogSchema), asyncHandler(catalogController.update.bind(catalogController)));
router.delete('/:id', requirePermission('catalog:delete', 'catalog:manage'), validate(idParamsSchema, 'params'), asyncHandler(catalogController.remove.bind(catalogController)));

export default router;
