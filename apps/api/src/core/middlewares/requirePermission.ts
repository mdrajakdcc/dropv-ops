import { Request, Response, NextFunction } from 'express';
import type { Permission } from '@dropv-ops/shared';
import { HttpException } from '../error-handlers/httpException';

export function isAdmin(req: Request): boolean {
  return (req.user?.roles || []).includes('admin');
}

export function requirePermission(...needed: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const perms = (req.user?.permissions || []) as Permission[];
    const ok = isAdmin(req) || needed.some((p) => perms.includes(p));
    if (!ok) {
      throw new HttpException(403, 'forbidden', 'Missing required permission');
    }
    next();
  };
}

export function requireAnyPermission(...needed: Permission[]) {
  return requirePermission(...needed);
}

export function hasPermission(req: Request, ...needed: Permission[]): boolean {
  if (isAdmin(req)) return true;
  const perms = (req.user?.permissions || []) as Permission[];
  return needed.some((p) => perms.includes(p));
}

export function requireRole(...roles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const userRoles = req.user?.roles || [];
    if (!roles.some((role) => userRoles.includes(role))) {
      throw new HttpException(403, 'forbidden', 'Missing required role');
    }
    next();
  };
}

export function isManager(req: Request): boolean {
  const roles = req.user?.roles || [];
  return roles.includes('admin') || roles.includes('sales_manager') || roles.includes('delivery_manager');
}
