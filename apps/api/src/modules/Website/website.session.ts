import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { readCookie } from '../../utils/readCookie';

export const WEBSITE_SESSION_COOKIE = 'dropv_website_session';
export const WEBSITE_SESSION_HEADER = 'x-website-session';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function cookieOptions() {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  const sameSiteRaw = (process.env.COOKIE_SAMESITE || 'lax').toLowerCase();
  const sameSite = sameSiteRaw === 'none' ? 'none' : sameSiteRaw === 'strict' ? 'strict' : 'lax';
  const secure = process.env.COOKIE_SECURE === 'true' || sameSite === 'none';
  return {
    httpOnly: true,
    sameSite: sameSite as 'lax' | 'strict' | 'none',
    path: '/',
    secure,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    ...(domain ? { domain } : {}),
  };
}

function readSessionId(req: Request): string | undefined {
  const header = String(req.headers[WEBSITE_SESSION_HEADER] || '').trim();
  if (UUID_RE.test(header)) return header;
  const cookie = readCookie(req, WEBSITE_SESSION_COOKIE);
  if (cookie && UUID_RE.test(cookie)) return cookie;
  return undefined;
}

export function getOrCreateWebsiteSession(req: Request, res: Response): string {
  const existing = readSessionId(req);
  const sessionId = existing || randomUUID();
  res.cookie(WEBSITE_SESSION_COOKIE, sessionId, cookieOptions());
  res.setHeader('X-Website-Session', sessionId);
  return sessionId;
}
