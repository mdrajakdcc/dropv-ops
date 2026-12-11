import jwt, { SignOptions, Algorithm } from 'jsonwebtoken';
import type { JwtPayload } from 'jsonwebtoken';
import type { Permission } from '@dropv-ops/shared';

export type Decoded = JwtPayload & {
  id: string;
  email?: string;
  roles?: string[];
  permissions?: Permission[];
  [k: string]: unknown;
};

const ACCESS_SECRET = () => process.env.JWT_SECRET || process.env.JWT_ACCESS_SECRET || 'changeme_access';
const REFRESH_SECRET = () => process.env.JWT_REFRESH_SECRET || 'changeme_refresh';
const ACCESS_EXPIRES_IN = () =>
  (process.env.JWT_EXPIRES_IN || process.env.JWT_ACCESS_EXPIRES || '8h') as SignOptions['expiresIn'];
const REFRESH_EXPIRES_IN = () =>
  (process.env.JWT_REFRESH_EXPIRES_IN || process.env.JWT_REFRESH_EXPIRES || '7d') as SignOptions['expiresIn'];
const ALG = () => (process.env.JWT_ALG || 'HS256') as Algorithm;

export function signAccessToken(payload: Omit<Decoded, 'iat' | 'exp'>): string {
  return jwt.sign(payload, ACCESS_SECRET(), {
    algorithm: ALG(),
    expiresIn: ACCESS_EXPIRES_IN(),
  } as SignOptions);
}

export function signRefreshToken(payload: { id: string }): string {
  return jwt.sign(payload, REFRESH_SECRET(), {
    algorithm: ALG(),
    expiresIn: REFRESH_EXPIRES_IN(),
  } as SignOptions);
}

export function verifyRefreshToken(token: string): { id: string } & jwt.JwtPayload {
  return jwt.verify(token, REFRESH_SECRET(), { algorithms: [ALG()] }) as {
    id: string;
  } & jwt.JwtPayload;
}
