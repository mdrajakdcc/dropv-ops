import { Request, Response, NextFunction } from 'express';
import jwt, { Algorithm } from 'jsonwebtoken';
import { HttpException } from '../error-handlers/httpException';
import type { Decoded } from '../../utils/jwt';

export type { Decoded };

declare global {
  namespace Express {
    interface Request {
      user: Decoded;
    }
  }
}

function extractBearer(req: Request): string | undefined {
  const raw = req.headers.authorization;
  if (!raw) return;
  let v = raw.trim();
  if (/^bearer\s/i.test(v)) v = v.replace(/^bearer\s/i, '').trim();
  return v || undefined;
}

export function jwtBearerAuth(options: { required?: boolean } = {}) {
  const { required = true } = options;
  const algorithms = [(process.env.JWT_ALG || 'HS256') as Algorithm];
  const secret = process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || '';

  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const token = extractBearer(req);
      if (!token) {
        if (!required) return next();
        throw new HttpException(401, 'unauthorized', 'Authorization header missing');
      }
      const payload = jwt.verify(token, secret, { algorithms }) as Decoded;
      req.user = payload;
      next();
    } catch (err: any) {
      if (!required) return next();
      if (err instanceof HttpException) return next(err);
      if (err.name === 'TokenExpiredError') {
        return next(new HttpException(401, 'token_expired', 'Token expired'));
      }
      next(new HttpException(401, 'invalid_token', 'Invalid token'));
    }
  };
}
