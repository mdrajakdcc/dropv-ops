import { ReactNode } from 'react';
import { useAuth } from '../auth';
import { can } from '../api';
import { ForbiddenPage } from './ForbiddenPage';

type RequirePermissionProps = {
  perm: string | string[];
  children: ReactNode;
  /** Optional custom denial UI; defaults to ForbiddenPage */
  fallback?: ReactNode;
};

/** Full-page / section gate: shows 403 when user lacks any listed permission. */
export function RequirePermission({
  perm,
  children,
  fallback,
}: RequirePermissionProps) {
  const { user } = useAuth();
  const perms = Array.isArray(perm) ? perm : [perm];
  if (!can(user, ...perms)) {
    return <>{fallback ?? <ForbiddenPage />}</>;
  }
  return <>{children}</>;
}
