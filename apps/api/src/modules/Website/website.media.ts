import type { NextFunction, Request, Response } from 'express';

/**
 * Catalog media is stored as a path on this API (/api/v1/website/file?name=…, /uploads/…), which the
 * Ops app resolves against its own origin. The website runs on another origin, so every website API
 * response gets those paths rewritten to absolute URLs.
 */
const MEDIA_PATH = /^\/(?:api\/(?:v1\/)?(?:website|public\/products)\/files?(?:[/?]|$)|uploads\/)/;

export function websiteMediaBase(req: Request) {
  const configured = (process.env.OPS_API_PUBLIC_URL || process.env.OPS_WEB_URL || '').trim();
  return (configured || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
}

export function absolutizeMedia<T>(value: T, base: string, depth = 0): T {
  if (depth > 12 || value == null) return value;
  if (typeof value === 'string') {
    return (MEDIA_PATH.test(value) ? `${base}${value}` : value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => absolutizeMedia(item, base, depth + 1)) as T;
  }
  if (typeof value === 'object') {
    if (value instanceof Date || Buffer.isBuffer(value)) return value;
    const withToJson = value as unknown as { toJSON?: () => unknown };
    const plain = typeof withToJson.toJSON === 'function' ? withToJson.toJSON() : value;
    if (plain !== value) return absolutizeMedia(plain as T, base, depth + 1);
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = absolutizeMedia(item, base, depth + 1);
    }
    return out as T;
  }
  return value;
}

/** Ops-only routes on the website router keep relative paths, so Ops never saves a host into the data. */
const OPS_ONLY_PATHS = /^\/(uploads|newsletter)(\/|$)/;

export function absoluteWebsiteMedia(req: Request, res: Response, next: NextFunction) {
  if (OPS_ONLY_PATHS.test(req.path)) return next();
  const json = res.json.bind(res);
  res.json = (body?: unknown) => json(absolutizeMedia(body, websiteMediaBase(req)));
  next();
}
