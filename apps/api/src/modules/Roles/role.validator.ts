import { z } from 'zod';
import { ACTIONS, RESOURCES } from '@dropv-ops/shared';

export const createRoleSchema = z.object({
  key: z.string().min(2).max(50).regex(/^[a-z0-9_]+$/),
  name: z.string().min(2).max(100),
  description: z.string().optional(),
  permissions: z.array(z.string()).default([]),
});

export const updateRoleSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  description: z.string().optional(),
  permissions: z.array(z.string()).optional(),
  isActive: z.boolean().optional(),
});

export const idParamsSchema = z.object({ id: z.string().min(1) });

export const permissionCatalog = {
  resources: RESOURCES,
  actions: ACTIONS,
};
