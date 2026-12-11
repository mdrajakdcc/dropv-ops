import { Router } from 'express';
import multer from 'multer';
import { productController } from './product.controller';
import { uploadProductImage } from './product.upload';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { HttpException } from '../../core/error-handlers/httpException';
import { createProductSchema, updateProductSchema, idParamsSchema, productModelNameSchema, productModelNameParamsSchema } from './product.validator';

const writePerms = ['products:manage', 'catalog:manage'] as const;

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
});

const router = Router();
router.use(jwtBearerAuth());

router.get(
  '/',
  requirePermission('products:read', 'products:manage', 'catalog:read', 'catalog:manage'),
  asyncHandler(productController.list.bind(productController))
);
router.get(
  '/models',
  requirePermission('products:read', 'products:manage', 'catalog:read', 'catalog:manage'),
  asyncHandler(productController.listModels.bind(productController))
);
router.post(
  '/models',
  requirePermission('products:create', 'products:update', ...writePerms),
  validate(productModelNameSchema),
  asyncHandler(productController.createModel.bind(productController))
);
router.delete(
  '/models/:name',
  requirePermission('products:delete', 'products:update', ...writePerms),
  validate(productModelNameParamsSchema, 'params'),
  asyncHandler(productController.removeModel.bind(productController))
);
router.post(
  '/uploads',
  requirePermission('products:create', 'products:update', ...writePerms),
  (req, res, next) => {
    memoryUpload.single('file')(req, res, (err: unknown) => {
      if (!err) return next();
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(new HttpException(400, 'file_too_large', 'File must be 100 MB or smaller'));
        }
        return next(new HttpException(400, 'upload_error', err.message));
      }
      return next(err);
    });
  },
  asyncHandler(uploadProductImage)
);
router.post(
  '/',
  requirePermission('products:create', ...writePerms),
  validate(createProductSchema),
  asyncHandler(productController.create.bind(productController))
);
router.patch(
  '/:id',
  requirePermission('products:update', ...writePerms),
  validate(idParamsSchema, 'params'),
  validate(updateProductSchema),
  asyncHandler(productController.update.bind(productController))
);
router.delete(
  '/:id',
  requirePermission('products:delete', ...writePerms),
  validate(idParamsSchema, 'params'),
  asyncHandler(productController.remove.bind(productController))
);

export default router;
