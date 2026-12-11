import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../core/middlewares/asyncHandler';
import { jwtBearerAuth } from '../../core/middlewares/jwtAuth';
import { requirePermission } from '../../core/middlewares/requirePermission';
import { confirmStripeCheckoutBySession } from './stripePayment.service';
import { HttpException } from '../../core/error-handlers/httpException';
import { z } from 'zod';
import { validate } from '../../core/middlewares/validate';

const router = Router();

/**
 * Public: after Stripe Checkout redirects to /success-payment, confirm paid via session id.
 * Auth is Stripe itself — we retrieve the session with the secret key.
 */
router.post(
  '/stripe/confirm-checkout',
  validate(z.object({ sessionId: z.string().min(1) })),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await confirmStripeCheckoutBySession(String(req.body.sessionId));
    res.json({ success: true, data: result });
  })
);

router.use(jwtBearerAuth());

router.post(
  '/maps/resolve',
  requirePermission('leads:update', 'leads:create', 'jobs:update', 'jobs:read', 'jobs:read_own'),
  validate(z.object({ url: z.string().min(8).max(2048) })),
  asyncHandler(async (req: Request, res: Response) => {
    let url: URL;
    try {
      url = new URL(String(req.body.url).trim());
    } catch {
      throw new HttpException(400, 'invalid_url', 'Invalid map URL');
    }

    const host = url.hostname.toLowerCase();
    const allowed =
      host === 'maps.app.goo.gl' ||
      host === 'goo.gl' ||
      host.endsWith('.google.com') ||
      host === 'google.com' ||
      host.endsWith('.google.ae') ||
      /^google\.[a-z.]+$/.test(host) ||
      host.startsWith('maps.google.');
    if (!allowed) {
      throw new HttpException(400, 'unsupported_host', 'Only Google Maps links are supported');
    }

    let current = url.toString();
    for (let i = 0; i < 6; i++) {
      const response = await fetch(current, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (compatible; DropvOps/1.0; +https://dropv.com) AppleWebKit/537.36',
          Accept: 'text/html,application/xhtml+xml',
        },
      });
      const location = response.headers.get('location');
      if (location && response.status >= 300 && response.status < 400) {
        current = new URL(location, current).toString();
        continue;
      }
      // Final page may still embed coords in the URL we already have
      break;
    }

    res.json({ success: true, data: { url: current } });
  })
);

export default router;
