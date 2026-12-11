import { Router } from 'express';
import { contactController } from './contact.controller';
import { asyncHandler } from '../../core/middlewares/asyncHandler';

const router = Router();

router.get('/', asyncHandler(contactController.getPublic.bind(contactController)));

export default router;
