import { ReactNode } from 'react';
import { useAuth } from '../auth';
import { can } from '../api';

type CanProps = {
  perm: string | string[];
  children: ReactNode;
  fallback?: ReactNode;
};

/** Renders children when the user has any of the listed permissions. */
export function Can({ perm, children, fallback = null }: CanProps) {
  const { user } = useAuth();
  const perms = Array.isArray(perm) ? perm : [perm];
  if (!can(user, ...perms)) return <>{fallback}</>;
  return <>{children}</>;
}
