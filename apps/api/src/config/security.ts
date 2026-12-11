import { Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

export function getAllowedOrigins(): string[] {
  const port = process.env.PORT || '4100';
  const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  for (const host of [
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'https://dropv.com',
    'https://www.dropv.com',
  ]) {
    if (!allowedOrigins.includes(host)) allowedOrigins.push(host);
  }
  return allowedOrigins;
}

export function applySecurityPolicies(app: Express): void {
  app.use(helmet({ contentSecurityPolicy: false }));

  const allowedOrigins = getAllowedOrigins();

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
          return cb(null, true);
        }
        cb(new Error('Not allowed by CORS'));
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Website-Session'],
      exposedHeaders: ['X-Website-Session'],
    })
  );

  const rateLimitMax = Math.max(
    100,
    parseInt(process.env.RATE_LIMIT_MAX || '3000', 10) || 3000
  );
  const rateLimitWindowMs = Math.max(
    60_000,
    parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10) || 15 * 60 * 1000
  );

  app.use(
    rateLimit({
      windowMs: rateLimitWindowMs,
      max: rateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
      // Stripe webhooks should not share the browser IP bucket
      skip: (req) => req.path.startsWith('/api/v1/integrations/stripe/'),
      message: { success: false, message: 'Too many requests, please try again later.' },
    })
  );
}
