import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { authController } from './auth.service';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { validate } from '../../core/middlewares/validate';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { loginSchema, refreshSchema } from './auth.validator';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many auth attempts' },
});

router.post('/login', authLimiter, validate(loginSchema), asyncHandler(authController.login.bind(authController)));
router.post('/refresh', validate(refreshSchema), asyncHandler(authController.refresh.bind(authController)));
router.get('/me', jwtBearerAuth(), asyncHandler(authController.me.bind(authController)));
/** Optional bearer — clears the stored refresh token when signed in */
router.post(
  '/logout',
  jwtBearerAuth({ required: false }),
  asyncHandler(authController.logout.bind(authController))
);

export default router;
