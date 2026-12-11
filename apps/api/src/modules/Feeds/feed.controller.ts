import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import type { Request, Response } from 'express';
import { HttpException } from '../../core/error-handlers/httpException';
import { getChatIo } from '../Chat/chat.socket';
import { Upload } from '../Uploads/upload.model';
import {
  buildS3Key,
  getS3Bucket,
  isS3Configured,
  putObjectBuffer,
  sanitizeFilename,
} from '../Uploads/upload.s3';
import { avatarUrlForUploadId, publicUploadUrl } from '../Users/avatar';
import { User } from '../Users/user.model';
import { Notification } from '../Notifications/notification.model';
import { FeedComment, FeedPost } from './feed.model';
import {
  AVATAR_TYPES,
  FEED_MEDIA_TYPES,
  FEED_REACTION_EMOJIS,
  isAdmin,
  loadPost,
  notifyFeedStaff,
  resolveAttachments,
  serializeComments,
  serializePerson,
  serializePosts,
} from './feed.service';

class FeedController {
  async listPosts(req: Request, res: Response) {
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const beforeRaw = typeof req.query.before === 'string' ? req.query.before : '';
    const before = beforeRaw ? new Date(beforeRaw) : null;
    const filter: Record<string, unknown> = { deletedAt: null };
    const authorId = typeof req.query.authorId === 'string' ? req.query.authorId : '';
    if (authorId) filter.authorId = authorId;
    if (before && !Number.isNaN(before.getTime())) filter.createdAt = { $lt: before };
    const posts = await FeedPost.find(filter)
      .select('authorId body attachments commentCount reactions createdAt updatedAt deletedAt')
      .populate('authorId', 'name email avatarUploadId')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    res.json({ success: true, data: await serializePosts(posts as any) });
  }

  async getPost(req: Request, res: Response) {
    const data = await loadPost(req.params.id);
    res.json({ success: true, data });
  }

  async createPost(req: Request, res: Response) {
    const body = String(req.body.body || '').trim();
    const attachmentIds = (req.body.attachmentIds || []) as string[];
    const attachments = await resolveAttachments(req.user.id, attachmentIds);
    const post = await FeedPost.create({
      authorId: req.user.id,
      body,
      attachments,
    });
    const data = await loadPost(post._id.toString());
    getChatIo()?.emit('feed:new', { post: data });
    const authorName = data.authorId?.name || 'Someone';
    void notifyFeedStaff({
      actorId: req.user.id,
      actorName: authorName,
      title: `${authorName} posted on TeemBOOK`,
      body: data.body || '',
      postId: data._id,
    });
    res.status(201).json({ success: true, data });
  }

  async deletePost(req: Request, res: Response) {
    const post = await FeedPost.findById(req.params.id);
    if (!post || post.deletedAt) throw new HttpException(404, 'not_found', 'Post not found');
    if (post.authorId.toString() !== req.user.id && !isAdmin(req.user.roles)) {
      throw new HttpException(403, 'forbidden', 'You can only delete your own post');
    }
    post.deletedAt = new Date();
    post.body = '';
    post.attachments = [];
    await post.save();
    getChatIo()?.emit('feed:deleted', { postId: post._id.toString() });
    res.json({ success: true, data: { _id: post._id.toString(), deletedAt: post.deletedAt } });
  }

  async listComments(req: Request, res: Response) {
    const post = await FeedPost.findById(req.params.id);
    if (!post || post.deletedAt) throw new HttpException(404, 'not_found', 'Post not found');
    const comments = await FeedComment.find({ postId: post._id })
      .populate('authorId', 'name email avatarUploadId')
      .sort({ createdAt: 1 })
      .lean();
    res.json({ success: true, data: await serializeComments(comments as any) });
  }

  async createComment(req: Request, res: Response) {
    const post = await FeedPost.findById(req.params.id);
    if (!post || post.deletedAt) throw new HttpException(404, 'not_found', 'Post not found');
    const parentId = req.body.parentId ? String(req.body.parentId) : '';
    if (parentId) {
      const parent = await FeedComment.findById(parentId);
      if (!parent || parent.deletedAt || parent.postId.toString() !== post._id.toString()) {
        throw new HttpException(400, 'invalid_parent', 'Reply target not found');
      }
      if (parent.parentId) {
        throw new HttpException(400, 'nested_reply', 'Replies can only be one level deep');
      }
    }
    const comment = await FeedComment.create({
      postId: post._id,
      authorId: req.user.id,
      body: String(req.body.body || '').trim(),
      parentId: parentId || null,
    });
    await FeedPost.updateOne({ _id: post._id }, { $inc: { commentCount: 1 } });
    const populated = await FeedComment.findById(comment._id).populate('authorId', 'name email avatarUploadId');
    const [data] = populated ? await serializeComments([populated]) : [];
    getChatIo()?.emit('feed:comment', { postId: post._id.toString(), comment: data });
    const authorName = data?.authorId?.name || 'Someone';
    const postId = post._id.toString();
    void notifyFeedStaff({
      actorId: req.user.id,
      actorName: authorName,
      title: data?.parentId ? `${authorName} replied on TeemBOOK` : `${authorName} commented on a post`,
      body: data?.body || '',
      postId,
      commentId: data?._id,
    });
    res.status(201).json({ success: true, data });
  }

  async deleteComment(req: Request, res: Response) {
    const comment = await FeedComment.findById(req.params.id);
    if (!comment || comment.deletedAt) throw new HttpException(404, 'not_found', 'Comment not found');
    if (comment.authorId.toString() !== req.user.id && !isAdmin(req.user.roles)) {
      throw new HttpException(403, 'forbidden', 'You can only delete your own comment');
    }
    comment.deletedAt = new Date();
    comment.body = '';
    await comment.save();
    await FeedPost.updateOne({ _id: comment.postId }, { $inc: { commentCount: -1 } });
    getChatIo()?.emit('feed:comment-deleted', { commentId: comment._id.toString(), postId: comment.postId.toString() });
    res.json({ success: true, data: { _id: comment._id.toString(), deletedAt: comment.deletedAt } });
  }

  async toggleReaction(req: Request, res: Response) {
    const post = await FeedPost.findById(req.params.id);
    if (!post || post.deletedAt) throw new HttpException(404, 'not_found', 'Post not found');
    const emoji = String(req.body.emoji || '').trim();
    if (!FEED_REACTION_EMOJIS.includes(emoji)) {
      throw new HttpException(400, 'invalid_emoji', 'That reaction is not allowed');
    }
    const uid = req.user.id;
    const already = post.reactions.find((r) => r.userIds.some((id) => id.toString() === uid));
    const alreadyEmoji = already?.emoji;
    post.reactions.forEach((r) => {
      r.userIds = r.userIds.filter((id) => id.toString() !== uid);
    });
    post.reactions = post.reactions.filter((r) => r.userIds.length);
    if (alreadyEmoji !== emoji) {
      const row = post.reactions.find((r) => r.emoji === emoji);
      if (row) row.userIds.push(new mongoose.Types.ObjectId(uid));
      else post.reactions.push({ emoji, userIds: [new mongoose.Types.ObjectId(uid)] } as any);
    }
    post.markModified('reactions');
    await post.save();
    const data = await loadPost(post._id.toString());
    getChatIo()?.emit('feed:reaction', { post: data });
    res.json({ success: true, data });
  }

  async upload(req: Request, res: Response) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file?.buffer?.length) throw new HttpException(400, 'file_required', 'Choose a file to upload');
    const mimeType = file.mimetype || 'application/octet-stream';
    if (!FEED_MEDIA_TYPES.has(mimeType)) {
      throw new HttpException(400, 'invalid_type', 'Only photos and videos are allowed');
    }
    const originalName = file.originalname || 'file';
    const safeName = sanitizeFilename(originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;

    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let filePath = '';
    try {
      s3Bucket = getS3Bucket();
      s3Key = buildS3Key({ folder: `feeds/${req.user.id}`, filename });
      await putObjectBuffer({ key: s3Key, body: file.buffer, contentType: mimeType });
      filePath = `s3://${s3Bucket}/${s3Key}`;
    } catch (err: any) {
      if (isS3Configured()) {
        throw new HttpException(502, 'storage_failed', err?.message || 'Could not store file in S3');
      }
      const root = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
      await fs.promises.mkdir(root, { recursive: true });
      await fs.promises.writeFile(path.join(root, filename), file.buffer);
      s3Key = null;
      s3Bucket = null;
      filePath = `/uploads/${filename}`;
    }

    const doc = await Upload.create({
      kind: 'feed',
      status: 'completed',
      filename,
      originalName,
      mimeType,
      size: file.size,
      path: filePath,
      s3Key,
      s3Bucket,
      uploadedBy: req.user.id,
      expiresAt: null,
    });

    res.status(201).json({
      success: true,
      data: {
        _id: doc._id.toString(),
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        size: doc.size,
        url: await publicUploadUrl(doc),
      },
    });
  }

  async uploadAvatar(req: Request, res: Response) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file?.buffer?.length) throw new HttpException(400, 'file_required', 'Choose a photo');
    const mimeType = file.mimetype || 'application/octet-stream';
    if (!AVATAR_TYPES.has(mimeType)) {
      throw new HttpException(400, 'invalid_type', 'Profile photo must be a JPEG, PNG, GIF, or WebP');
    }
    const originalName = file.originalname || 'avatar.jpg';
    const safeName = sanitizeFilename(originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;

    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let filePath = '';
    try {
      s3Bucket = getS3Bucket();
      s3Key = buildS3Key({ folder: `avatars/${req.user.id}`, filename });
      await putObjectBuffer({ key: s3Key, body: file.buffer, contentType: mimeType });
      filePath = `s3://${s3Bucket}/${s3Key}`;
    } catch (err: any) {
      if (isS3Configured()) {
        throw new HttpException(502, 'storage_failed', err?.message || 'Could not store file in S3');
      }
      const root = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
      await fs.promises.mkdir(root, { recursive: true });
      await fs.promises.writeFile(path.join(root, filename), file.buffer);
      s3Key = null;
      s3Bucket = null;
      filePath = `/uploads/${filename}`;
    }

    const doc = await Upload.create({
      kind: 'avatar',
      status: 'completed',
      filename,
      originalName,
      mimeType,
      size: file.size,
      path: filePath,
      s3Key,
      s3Bucket,
      uploadedBy: req.user.id,
      expiresAt: null,
    });
    await User.findByIdAndUpdate(req.user.id, { avatarUploadId: doc._id });
    const person = await User.findById(req.user.id);
    const data = person ? await serializePerson(person) : { avatarUrl: await avatarUrlForUploadId(doc._id) };
    getChatIo()?.emit('feed:avatar', { userId: req.user.id, avatarUrl: data.avatarUrl });
    getChatIo()?.emit('feed:profile', data);
    res.status(201).json({ success: true, data });
  }

  async uploadCover(req: Request, res: Response) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file?.buffer?.length) throw new HttpException(400, 'file_required', 'Choose a cover photo');
    const mimeType = file.mimetype || 'application/octet-stream';
    if (!AVATAR_TYPES.has(mimeType)) {
      throw new HttpException(400, 'invalid_type', 'Cover photo must be a JPEG, PNG, GIF, or WebP');
    }
    const originalName = file.originalname || 'cover.jpg';
    const safeName = sanitizeFilename(originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;

    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let filePath = '';
    try {
      s3Bucket = getS3Bucket();
      s3Key = buildS3Key({ folder: `covers/${req.user.id}`, filename });
      await putObjectBuffer({ key: s3Key, body: file.buffer, contentType: mimeType });
      filePath = `s3://${s3Bucket}/${s3Key}`;
    } catch (err: any) {
      if (isS3Configured()) {
        throw new HttpException(502, 'storage_failed', err?.message || 'Could not store file in S3');
      }
      const root = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
      await fs.promises.mkdir(root, { recursive: true });
      await fs.promises.writeFile(path.join(root, filename), file.buffer);
      s3Key = null;
      s3Bucket = null;
      filePath = `/uploads/${filename}`;
    }

    const doc = await Upload.create({
      kind: 'cover',
      status: 'completed',
      filename,
      originalName,
      mimeType,
      size: file.size,
      path: filePath,
      s3Key,
      s3Bucket,
      uploadedBy: req.user.id,
      expiresAt: null,
    });
    await User.findByIdAndUpdate(req.user.id, { coverUploadId: doc._id });
    const person = await User.findById(req.user.id);
    if (!person) throw new HttpException(404, 'not_found', 'User not found');
    const data = await serializePerson(person);
    getChatIo()?.emit('feed:profile', data);
    res.status(201).json({ success: true, data });
  }

  async getPerson(req: Request, res: Response) {
    const user = await User.findOne({ _id: req.params.id, deletedAt: null }).select(
      'name email bio avatarUploadId coverUploadId createdAt'
    );
    if (!user) throw new HttpException(404, 'not_found', 'Profile not found');
    res.json({ success: true, data: await serializePerson(user) });
  }

  async updateProfile(req: Request, res: Response) {
    const user = await User.findById(req.user.id);
    if (!user || user.deletedAt) throw new HttpException(404, 'not_found', 'Profile not found');
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    if (name) user.name = name;
    if (typeof req.body.bio === 'string') user.bio = req.body.bio.trim();
    await user.save();
    const data = await serializePerson(user);
    getChatIo()?.emit('feed:profile', data);
    getChatIo()?.emit('feed:avatar', { userId: data._id, avatarUrl: data.avatarUrl, name: data.name });
    res.json({ success: true, data });
  }

  async listNotifications(req: Request, res: Response) {
    const filter = { userId: req.user.id, 'meta.kind': 'feed' };
    if (String(req.query.preview || '') === '1') {
      const unreadCount = await Notification.countDocuments({ ...filter, read: false });
      res.json({ success: true, data: { unreadCount, items: [] } });
      return;
    }
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const [items, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
      Notification.countDocuments({ ...filter, read: false }),
    ]);
    res.json({
      success: true,
      data: {
        unreadCount,
        items: items.map((n) => ({
          _id: n._id.toString(),
          title: n.title,
          body: n.body,
          link: n.link || '',
          read: n.read,
          postId: String(n.meta?.postId || ''),
          commentId: n.meta?.commentId ? String(n.meta.commentId) : null,
          actorName: String(n.meta?.actorName || ''),
          createdAt: n.createdAt,
        })),
      },
    });
  }

  async markNotificationRead(req: Request, res: Response) {
    await Notification.updateOne(
      { _id: req.params.id, userId: req.user.id, 'meta.kind': 'feed' },
      { read: true }
    );
    res.json({ success: true });
  }

  async markAllNotificationsRead(req: Request, res: Response) {
    await Notification.updateMany(
      { userId: req.user.id, 'meta.kind': 'feed', read: false },
      { read: true }
    );
    res.json({ success: true });
  }
}

export const feedController = new FeedController();
