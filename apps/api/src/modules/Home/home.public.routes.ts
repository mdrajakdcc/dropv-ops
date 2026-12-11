import { Router } from 'express';
import { homeController } from './home.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';

const router = Router();

router.get('/', asyncHandler(homeController.getPublic.bind(homeController)));

export default router;
