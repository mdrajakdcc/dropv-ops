import { z } from 'zod';
import mongoose from 'mongoose';

export const objectId = z
  .string()
  .refine((v) => mongoose.isValidObjectId(v), { message: 'Invalid id' });

export const idParamsSchema = z.object({
  id: objectId,
});

export const postsQuerySchema = z.object({
  before: z.string().optional(),
  authorId: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  bio: z.string().trim().max(300).optional(),
});

export const createPostSchema = z
  .object({
    body: z.string().trim().max(5000).optional().default(''),
    attachmentIds: z.array(objectId).max(8).optional().default([]),
  })
  .refine((v) => Boolean(v.body?.trim()) || v.attachmentIds.length > 0, {
    message: 'Write something or attach a photo/video',
  });

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  parentId: objectId.optional().nullable(),
});

export const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});
