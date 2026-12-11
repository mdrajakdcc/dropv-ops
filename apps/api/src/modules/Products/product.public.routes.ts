import { Router } from 'express';
import { productController } from './product.controller';
import { redirectProductFile } from './product.upload';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { slugParamsSchema } from './product.validator';

const router = Router();

router.get('/file', asyncHandler(redirectProductFile));
router.get('/files/:filename', asyncHandler(redirectProductFile));
router.get('/', asyncHandler(productController.listPublic.bind(productController)));
router.get(
  '/:slug',
  validate(slugParamsSchema, 'params'),
  asyncHandler(productController.getPublic.bind(productController))
);

export default router;
