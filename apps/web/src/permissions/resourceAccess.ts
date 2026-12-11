import type { Action, Resource } from '@dropv-ops/shared';
import { AuthUser, can } from '../api';

/** Exact OR check against user.permissions (same as can()). */
export function canAny(user: AuthUser | null, ...perms: string[]) {
  return can(user, ...perms);
}

/**
 * Resource access helper:
 * - for read/update also accepts `*_own`
 * - also accepts `resource:manage` (Admin-style OR)
 */
export function resourceAccess(
  user: AuthUser | null,
  resource: Resource,
  action: Action
): boolean {
  const keys = [`${resource}:${action}`, `${resource}:manage`];
  if (action === 'read' || action === 'update') {
    keys.push(`${resource}:${action}_own`);
  }
  return can(user, ...keys);
}

export function canRead(user: AuthUser | null, resource: Resource) {
  return resourceAccess(user, resource, 'read');
}

export function canCreate(user: AuthUser | null, resource: Resource) {
  return resourceAccess(user, resource, 'create');
}

export function canUpdate(user: AuthUser | null, resource: Resource) {
  return resourceAccess(user, resource, 'update');
}

export function canDelete(user: AuthUser | null, resource: Resource) {
  return resourceAccess(user, resource, 'delete');
}
