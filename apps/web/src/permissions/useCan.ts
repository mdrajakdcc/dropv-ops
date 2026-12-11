import { useAuth } from '../auth';
import { can } from '../api';
import { resourceAccess } from './resourceAccess';
import type { Action, Resource } from '@dropv-ops/shared';

export function useCan() {
  const { user } = useAuth();
  return {
    user,
    can: (...perms: string[]) => can(user, ...perms),
    resourceAccess: (resource: Resource, action: Action) =>
      resourceAccess(user, resource, action),
  };
}
