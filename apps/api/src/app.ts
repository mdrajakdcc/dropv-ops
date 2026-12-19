import express from 'express';
import path from 'path';
import compression from 'compression';
import morgan from 'morgan';
import { applySecurityPolicies } from './config/security';
import { errorHandler } from './core/error-handlers';
import { asyncHandler } from './core/middlewares/asyncHandler';
import { logger } from './core/logger';
import { handleStripeWebhookEvent } from './modules/Integrations/stripePayment.service';
import routes from './routes';
import websiteRoutes from './modules/Website/website.routes';
import { redirectShortLink } from './modules/ShortLinks/shortLink.redirect';

const app = express();

// nginx / ngrok tunnels send X-Forwarded-For — required by express-rate-limit
app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS || 1) || 1);

applySecurityPolicies(app);

// Stripe webhooks need the raw body for signature verification
app.post(
  '/api/v1/integrations/stripe/webhook',
  express.raw({ type: 'application/json' }),
  asyncHandler(async (req, res) => {
    const result = await handleStripeWebhookEvent(
      req.body as Buffer,
      req.headers['stripe-signature'] as string | undefined
    );
    res.json(result);
  })
);

const bodyLimit = process.env.BODY_LIMIT || '100mb';
app.use(express.json({ limit: bodyLimit }));
app.use(express.urlencoded({ extended: true, limit: bodyLimit }));
app.use(compression());
app.use(morgan('dev'));

const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
app.use('/uploads', express.static(uploadDir));

app.get('/health', (_req, res) => {
  res.status(200).json({ success: true, status: 'ok', service: 'dropv-ops-api' });
});

app.get('/s/:code', asyncHandler(redirectShortLink));

app.use('/api/v1', routes);
// dropv.com calls the website API without the version prefix (https://api.dropv.com/api/website/...).
app.use('/api/website', websiteRoutes);
app.use(errorHandler);

export { app, logger };
