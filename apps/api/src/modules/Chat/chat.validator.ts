import { z } from 'zod';
import mongoose from 'mongoose';
import { ENTITY_KINDS } from './chat.model';

export const objectId = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid id' });

export const idParamsSchema = z.object({
  id: objectId,
});

export const messageIdParamsSchema = z.object({
  id: objectId,
});

export const memberParamsSchema = z.object({
  id: objectId,
  userId: objectId,
});

const entitySchema = z.object({
  kind: z.enum(ENTITY_KINDS),
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(200),
  subtitle: z.string().trim().max(200).optional().default(''),
  href: z.string().trim().max(500).optional().default(''),
  extra: z.record(z.unknown()).optional(),
});

export const createChannelSchema = z.object({
  type: z.enum(['group', 'public']),
  name: z.string().trim().min(1).max(80),
  topic: z.string().trim().max(240).optional(),
  memberIds: z.array(objectId).max(100).optional().default([]),
});

export const createDmSchema = z.object({
  userId: objectId,
});

export const addMembersSchema = z.object({
  userIds: z.array(objectId).min(1).max(50),
});

export const patchChannelSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.pinned !== undefined || v.archived !== undefined, {
    message: 'Nothing to update',
  });

export const createMessageSchema = z
  .object({
    body: z.string().max(8000).optional().default(''),
    parentId: objectId.nullable().optional(),
    attachmentIds: z.array(objectId).max(8).optional().default([]),
    entities: z.array(entitySchema).max(8).optional().default([]),
    mentions: z.array(objectId).max(20).optional().default([]),
  })
  .refine(
    (v) =>
      Boolean(v.body?.trim()) ||
      (v.attachmentIds && v.attachmentIds.length > 0) ||
      (v.entities && v.entities.length > 0),
    { message: 'Message needs text, an attachment, or an entity card' }
  );

export const patchMessageSchema = z.object({
  body: z.string().trim().min(1).max(8000),
});

export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

export const syncQuerySchema = z.object({
  since: z.string().optional(),
  channelId: objectId.optional(),
  threadId: objectId.optional(),
});

export const messagesQuerySchema = z.object({
  before: z.string().optional(),
  around: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(50),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(200),
  channelId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(30),
});

export const entitiesQuerySchema = z.object({
  type: z.enum(['job', 'lead', 'customer', 'box', 'ticket', 'user']),
  q: z.string().trim().max(120).optional().default(''),
});

export const createCallSchema = z.object({
  kind: z.enum(['audio', 'video']),
  callId: z.string().trim().min(8).max(80).optional(),
});

export const callIdParamsSchema = z.object({
  callId: z.string().trim().min(8).max(80),
});
