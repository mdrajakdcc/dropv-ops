import { ReactNode } from 'react';
import { useAuth } from '../auth';
import { hasRole } from '../api';
import { ForbiddenPage } from './ForbiddenPage';

export function RequireRole({
  role,
  children,
  fallback,
}: {
  role: string | string[];
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const { user } = useAuth();
  const needed = Array.isArray(role) ? role : [role];
  if (!needed.some((r) => hasRole(user, r))) {
    return <>{fallback ?? <ForbiddenPage />}</>;
  }
  return <>{children}</>;
}
