import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { ChatChannel, ChatMember, ChatMessage } from './chat.model';
import { User } from '../Users/user.model';
import { avatarUrlsByUserIds } from '../Users/avatar';
import { Upload } from '../Uploads/upload.model';
import {
  buildS3Key,
  createPresignedGetUrl,
  getS3Bucket,
  isS3Configured,
  putObjectBuffer,
  sanitizeFilename,
} from '../Uploads/upload.s3';
import { HttpException } from '../../core/error-handlers/httpException';
import { searchEntities } from './chat.entities';
import {
  emitToChannel,
  emitToChannelMembers,
  emitToUser,
  notifyChatRecipients,
} from './chat.socket';
import {
  acceptChatCall,
  hangupChatCall,
  rejectChatCall,
  startChatCall,
} from './chat.call-socket';
import {
  assertMember,
  bumpChannel,
  ensureOrgMembership,
  findOrCreateDm,
  getChannelOrThrow,
  getMember,
  listChannelsForUser,
  loadMessage,
  markRead,
  previewFromParts,
  resolveAttachments,
  serializeMessages,
  totalUnread,
  touchPresence,
} from './chat.service';

function escapeRegex(q: string) {
  return q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

class ChatController {
  private async ready(req: Request) {
    await touchPresence(req.user.id);
    await ensureOrgMembership(req.user.id);
  }

  async unreadCount(req: Request, res: Response) {
    await this.ready(req);
    const count = await totalUnread(req.user.id);
    res.json({ success: true, data: { count } });
  }

  async listUsers(req: Request, res: Response) {
    await this.ready(req);
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const filter: Record<string, unknown> = {
      deletedAt: null,
      isActive: true,
      _id: { $ne: req.user.id },
    };
    if (q) {
      const regex = new RegExp(escapeRegex(q), 'i');
      filter.$or = [{ name: regex }, { email: regex }];
    }
    const items = await User.find(filter)
      .select('_id name email lastSeenAt avatarUploadId')
      .sort({ name: 1 })
      .limit(80);
    const avatars = await avatarUrlsByUserIds(items.map((u) => u._id.toString()));
    res.json({
      success: true,
      data: items.map((u) => ({
        _id: u._id.toString(),
        name: u.name,
        email: u.email,
        lastSeenAt: u.lastSeenAt || null,
        avatarUrl: avatars.get(u._id.toString()) || '',
      })),
    });
  }

  async listChannels(req: Request, res: Response) {
    await this.ready(req);
    const items = await listChannelsForUser(req.user.id);
    res.json({ success: true, data: items });
  }

  async sync(req: Request, res: Response) {
    await this.ready(req);
    const sinceRaw = typeof req.query.since === 'string' ? req.query.since : '';
    const since = sinceRaw ? new Date(sinceRaw) : null;
    const sinceOk = since && !Number.isNaN(since.getTime());
    const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : '';
    const threadId = typeof req.query.threadId === 'string' ? req.query.threadId : '';

    const channels = await listChannelsForUser(req.user.id);
    let messages: Awaited<ReturnType<typeof serializeMessages>> = [];
    let thread: Awaited<ReturnType<typeof serializeMessages>> = [];
    let presence: { _id: string; lastSeenAt: Date | null; lastReadAt: Date | null }[] = [];

    if (channelId) {
      await assertMember(channelId, req.user.id);
      await markRead(channelId, req.user.id);
      const msgFilter: Record<string, unknown> = { channelId, parentId: null };
      if (sinceOk) {
        const overlap = new Date(since.getTime() - 15_000);
        msgFilter.$or = [
          { createdAt: { $gte: overlap } },
          { updatedAt: { $gte: overlap } },
          { deletedAt: { $gte: overlap } },
        ];
      }
      const raw = await ChatMessage.find(msgFilter)
        .populate('authorId', 'name email lastSeenAt')
        .sort({ createdAt: 1 })
        .limit(sinceOk ? 200 : 50);
      messages = await serializeMessages(raw);

      if (threadId) {
        const threadFilter: Record<string, unknown> = {
          $or: [{ _id: threadId }, { parentId: threadId }],
        };
        if (sinceOk) {
          threadFilter.updatedAt = { $gt: since };
        }
        const threadRaw = await ChatMessage.find(threadFilter)
          .populate('authorId', 'name email lastSeenAt')
          .sort({ createdAt: 1 })
          .limit(200);
        thread = await serializeMessages(threadRaw);
      }

      const members = await ChatMember.find({ channelId }).select('userId lastReadAt');
      const users = await User.find({
        _id: { $in: members.map((m) => m.userId) },
      }).select('_id lastSeenAt');
      const seen = new Map(users.map((u) => [u._id.toString(), u.lastSeenAt || null]));
      presence = members.map((m) => ({
        _id: m.userId.toString(),
        lastSeenAt: seen.get(m.userId.toString()) || null,
        lastReadAt: m.lastReadAt || null,
      }));
    }

    res.json({
      success: true,
      data: {
        serverTime: new Date().toISOString(),
        channels,
        messages,
        thread,
        presence,
      },
    });
  }

  async createDm(req: Request, res: Response) {
    await this.ready(req);
    const channel = await findOrCreateDm(req.user.id, req.body.userId);
    const items = await listChannelsForUser(req.user.id);
    const summary = items.find((c) => c._id === channel._id.toString());
    const channelId = channel._id.toString();
    emitToUser(req.body.userId, 'channel:updated', { channelId });
    emitToUser(req.user.id, 'channel:updated', { channelId });
    res.status(201).json({ success: true, data: summary });
  }

  async createChannel(req: Request, res: Response) {
    await this.ready(req);
    const { type, name, topic, memberIds } = req.body as {
      type: 'group' | 'public';
      name: string;
      topic?: string;
      memberIds: string[];
    };
    const channel = await ChatChannel.create({
      type,
      name,
      topic: topic || '',
      createdBy: req.user.id,
      lastMessageAt: new Date(),
    });
    const uniqueIds = [...new Set([req.user.id, ...memberIds])];
    const users = await User.find({
      _id: { $in: uniqueIds },
      deletedAt: null,
      isActive: true,
    }).select('_id');
    await ChatMember.insertMany(
      users.map((u) => ({
        channelId: channel._id,
        userId: u._id,
        role: u._id.toString() === req.user.id ? 'owner' : 'member',
        lastReadAt: new Date(),
        joinedAt: new Date(),
      }))
    );
    const items = await listChannelsForUser(req.user.id);
    const summary = items.find((c) => c._id === channel._id.toString());
    const channelId = channel._id.toString();
    emitToChannel(channelId, 'channel:updated', { channelId });
    await emitToChannelMembers(channelId, 'channel:updated', { channelId });
    res.status(201).json({ success: true, data: summary });
  }

  async joinChannel(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    if (channel.type !== 'public') {
      throw new HttpException(403, 'forbidden', 'Only public channels can be joined');
    }
    await ChatMember.updateOne(
      { channelId: channel._id, userId: req.user.id },
      { $setOnInsert: { role: 'member', lastReadAt: new Date(), joinedAt: new Date() } },
      { upsert: true }
    );
    const items = await listChannelsForUser(req.user.id);
    const channelId = channel._id.toString();
    emitToUser(req.user.id, 'channel:updated', { channelId });
    res.json({ success: true, data: items.find((c) => c._id === channel._id.toString()) });
  }

  async leaveChannel(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    if (channel.type === 'org' || channel.type === 'dm') {
      throw new HttpException(403, 'forbidden', 'Cannot leave this conversation');
    }
    await ChatMember.deleteOne({ channelId: channel._id, userId: req.user.id });
    emitToUser(req.user.id, 'channel:updated', { channelId: channel._id.toString() });
    res.json({ success: true });
  }

  async patchChannel(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    const member = await assertMember(channel._id.toString(), req.user.id);
    const { name, pinned, archived } = req.body as {
      name?: string;
      pinned?: boolean;
      archived?: boolean;
    };

    if (typeof pinned === 'boolean') {
      member.pinnedAt = pinned ? new Date() : null;
    }
    if (typeof archived === 'boolean') {
      member.hiddenAt = archived ? new Date() : null;
    }
    if (name) {
      if (channel.type === 'group' || channel.type === 'public') {
        channel.name = name;
        await channel.save();
      } else {
        member.nickname = name;
      }
    }
    await member.save();

    const items = await listChannelsForUser(req.user.id);
    const channelId = channel._id.toString();
    emitToUser(req.user.id, 'channel:updated', { channelId });
    if (name && (channel.type === 'group' || channel.type === 'public')) {
      await emitToChannelMembers(channelId, 'channel:updated', { channelId });
    }
    res.json({
      success: true,
      data: items.find((c) => c._id === channel._id.toString()) || {
        _id: channel._id.toString(),
        archived: Boolean(member.hiddenAt),
        pinned: Boolean(member.pinnedAt),
      },
    });
  }

  async removeChannel(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    if (channel.type === 'org') {
      throw new HttpException(403, 'forbidden', 'Cannot delete the company channel');
    }
    if (channel.type === 'dm') {
      const member = await assertMember(channel._id.toString(), req.user.id);
      member.hiddenAt = new Date();
      await member.save();
      emitToUser(req.user.id, 'channel:updated', { channelId: channel._id.toString() });
      res.json({ success: true });
      return;
    }
    await ChatMember.deleteOne({ channelId: channel._id, userId: req.user.id });
    emitToUser(req.user.id, 'channel:updated', { channelId: channel._id.toString() });
    res.json({ success: true });
  }

  async addMembers(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    if (channel.type !== 'group') {
      throw new HttpException(400, 'invalid_channel', 'Can only invite to private groups');
    }
    await assertMember(channel._id.toString(), req.user.id);
    const users = await User.find({
      _id: { $in: req.body.userIds },
      deletedAt: null,
      isActive: true,
    }).select('_id');
    for (const u of users) {
      await ChatMember.updateOne(
        { channelId: channel._id, userId: u._id },
        { $setOnInsert: { role: 'member', lastReadAt: new Date(), joinedAt: new Date() } },
        { upsert: true }
      );
      emitToUser(u._id.toString(), 'channel:updated', { channelId: channel._id.toString() });
    }
    res.json({ success: true });
  }

  async removeMember(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    if (channel.type !== 'group') {
      throw new HttpException(400, 'invalid_channel', 'Can only remove members from private groups');
    }
    const me = await assertMember(channel._id.toString(), req.user.id);
    const targetId = req.params.userId;
    if (targetId !== req.user.id && me.role !== 'owner') {
      throw new HttpException(403, 'forbidden', 'Only the owner can remove other members');
    }
    await ChatMember.deleteOne({ channelId: channel._id, userId: targetId });
    emitToUser(targetId, 'channel:updated', { channelId: channel._id.toString() });
    res.json({ success: true });
  }

  async listMessages(req: Request, res: Response) {
    await this.ready(req);
    const channelId = req.params.id;
    await assertMember(channelId, req.user.id);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const around = typeof req.query.around === 'string' ? req.query.around : '';
    const beforeRaw = typeof req.query.before === 'string' ? req.query.before : '';

    if (around && mongoose.isValidObjectId(around)) {
      const pivot = await ChatMessage.findOne({ _id: around, channelId, parentId: null });
      if (!pivot) throw new HttpException(404, 'not_found', 'Message not found');
      const [before, after] = await Promise.all([
        ChatMessage.find({
          channelId,
          parentId: null,
          createdAt: { $lte: pivot.createdAt },
        })
          .populate('authorId', 'name email lastSeenAt')
          .sort({ createdAt: -1 })
          .limit(limit),
        ChatMessage.find({
          channelId,
          parentId: null,
          createdAt: { $gt: pivot.createdAt },
        })
          .populate('authorId', 'name email lastSeenAt')
          .sort({ createdAt: 1 })
          .limit(20),
      ]);
      const items = await serializeMessages([...before.reverse(), ...after]);
      res.json({ success: true, data: items });
      return;
    }

    const filter: Record<string, unknown> = { channelId, parentId: null };
    if (beforeRaw) {
      const before = new Date(beforeRaw);
      if (!Number.isNaN(before.getTime())) filter.createdAt = { $lt: before };
    }
    const raw = await ChatMessage.find(filter)
      .populate('authorId', 'name email lastSeenAt')
      .sort({ createdAt: -1 })
      .limit(limit);
    const items = await serializeMessages(raw.reverse());
    res.json({ success: true, data: items });
  }

  async listThread(req: Request, res: Response) {
    await this.ready(req);
    const parent = await ChatMessage.findById(req.params.id);
    if (!parent) throw new HttpException(404, 'not_found', 'Message not found');
    await assertMember(parent.channelId.toString(), req.user.id);
    const raw = await ChatMessage.find({
      $or: [{ _id: parent._id }, { parentId: parent._id }],
    })
      .populate('authorId', 'name email lastSeenAt')
      .sort({ createdAt: 1 });
    res.json({ success: true, data: await serializeMessages(raw) });
  }

  async createMessage(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    await assertMember(channel._id.toString(), req.user.id);

    const parentId = req.body.parentId || null;
    if (parentId) {
      const parent = await ChatMessage.findOne({ _id: parentId, channelId: channel._id, parentId: null });
      if (!parent) throw new HttpException(404, 'not_found', 'Thread root not found');
    }

    const attachments = await resolveAttachments(req.user.id, req.body.attachmentIds || []);
    const body = String(req.body.body || '').trim();
    const entities = req.body.entities || [];
    const mentions = [...new Set((req.body.mentions || []) as string[])].filter((id) => id !== req.user.id);

    const msg = await ChatMessage.create({
      channelId: channel._id,
      authorId: req.user.id,
      body,
      parentId,
      attachments,
      entities,
      mentions,
    });

    if (parentId) {
      await ChatMessage.updateOne({ _id: parentId }, { $inc: { replyCount: 1 } });
    }

    const preview = previewFromParts(
      body,
      entities.map((e: { label: string }) => e.label),
      attachments.length
    );
    await bumpChannel(channel, preview);

    const populated = await ChatMessage.findById(msg._id).populate('authorId', 'name email lastSeenAt');
    const [data] = await serializeMessages(populated ? [populated] : []);
    const channelId = channel._id.toString();
    const payload = { message: data };
    emitToChannel(channelId, 'message:new', payload);
    await emitToChannelMembers(channelId, 'message:new', payload);
    if (parentId) {
      const parent = await loadMessage(parentId);
      emitToChannel(channelId, 'message:updated', { message: parent });
    }
    await emitToChannelMembers(channelId, 'channel:updated', { channelId }, req.user.id);
    const authorName = data?.authorId?.name || 'Someone';
    await notifyChatRecipients({
      channelId,
      channelType: channel.type,
      channelName: channel.name,
      authorId: req.user.id,
      authorName,
      messageId: msg._id.toString(),
      preview,
      mentions,
    });
    res.status(201).json({ success: true, data });
  }

  async patchMessage(req: Request, res: Response) {
    await this.ready(req);
    const msg = await ChatMessage.findById(req.params.id);
    if (!msg || msg.deletedAt) throw new HttpException(404, 'not_found', 'Message not found');
    await assertMember(msg.channelId.toString(), req.user.id);
    if (msg.authorId.toString() !== req.user.id) {
      throw new HttpException(403, 'forbidden', 'You can only edit your own messages');
    }
    msg.body = req.body.body;
    msg.editedAt = new Date();
    await msg.save();
    const data = await loadMessage(msg._id.toString());
    emitToChannel(msg.channelId.toString(), 'message:updated', { message: data });
    res.json({ success: true, data });
  }

  async deleteMessage(req: Request, res: Response) {
    await this.ready(req);
    const msg = await ChatMessage.findById(req.params.id);
    if (!msg) throw new HttpException(404, 'not_found', 'Message not found');
    await assertMember(msg.channelId.toString(), req.user.id);
    if (msg.authorId.toString() !== req.user.id) {
      throw new HttpException(403, 'forbidden', 'You can only delete your own messages');
    }
    msg.deletedAt = new Date();
    msg.body = '';
    msg.attachments = [];
    msg.entities = [];
    await msg.save();
    const data = await loadMessage(msg._id.toString());
    emitToChannel(msg.channelId.toString(), 'message:deleted', { message: data });
    res.json({ success: true, data });
  }

  async toggleReaction(req: Request, res: Response) {
    await this.ready(req);
    const msg = await ChatMessage.findById(req.params.id);
    if (!msg || msg.deletedAt) throw new HttpException(404, 'not_found', 'Message not found');
    await assertMember(msg.channelId.toString(), req.user.id);
    const emoji = req.body.emoji;
    const uid = req.user.id;
    const existing = msg.reactions.find((r) => r.emoji === emoji);
    if (existing) {
      const has = existing.userIds.some((id) => id.toString() === uid);
      if (has) {
        existing.userIds = existing.userIds.filter((id) => id.toString() !== uid);
        if (!existing.userIds.length) {
          msg.reactions = msg.reactions.filter((r) => r.emoji !== emoji);
        }
      } else {
        existing.userIds.push(new mongoose.Types.ObjectId(uid));
      }
    } else {
      msg.reactions.push({ emoji, userIds: [new mongoose.Types.ObjectId(uid)] });
    }
    msg.markModified('reactions');
    await msg.save();
    const data = await loadMessage(msg._id.toString());
    emitToChannel(msg.channelId.toString(), 'reaction:updated', { message: data });
    res.json({ success: true, data });
  }

  async markRead(req: Request, res: Response) {
    await this.ready(req);
    await markRead(req.params.id, req.user.id);
    emitToChannel(req.params.id, 'presence:updated', {
      userId: req.user.id,
      channelId: req.params.id,
      lastReadAt: new Date().toISOString(),
    });
    emitToUser(req.user.id, 'unread:changed', { channelId: req.params.id });
    res.json({ success: true });
  }

  async search(req: Request, res: Response) {
    await this.ready(req);
    const q = String(req.query.q || '').trim();
    const channelId = typeof req.query.channelId === 'string' ? req.query.channelId : '';
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 30));

    const memberships = await ChatMember.find({ userId: req.user.id }).select('channelId');
    const allowed = memberships.map((m) => m.channelId);
    if (channelId) {
      await assertMember(channelId, req.user.id);
    }
    const filter: Record<string, unknown> = {
      deletedAt: null,
      channelId: channelId ? channelId : { $in: allowed },
    };

    const regex = new RegExp(escapeRegex(q), 'i');
    let raw = await ChatMessage.find({ ...filter, body: regex })
      .populate('authorId', 'name email lastSeenAt')
      .sort({ createdAt: -1 })
      .limit(limit);

    if (!raw.length) {
      try {
        raw = await ChatMessage.find({ ...filter, $text: { $search: q } }, { score: { $meta: 'textScore' } })
          .populate('authorId', 'name email lastSeenAt')
          .sort({ score: { $meta: 'textScore' } })
          .limit(limit);
      } catch {
        raw = [];
      }
    }

    const serialized = await serializeMessages(raw);
    const channelDocs = await ChatChannel.find({
      _id: { $in: [...new Set(raw.map((m) => m.channelId.toString()))] },
    }).select('_id name type');
    const names = new Map(channelDocs.map((c) => [c._id.toString(), c.name || c.type]));

    res.json({
      success: true,
      data: serialized.map((m, i) => ({
        ...m,
        channelName: names.get(raw[i].channelId.toString()) || 'channel',
        snippet: (raw[i].body || '').slice(0, 160),
      })),
    });
  }

  async entities(req: Request, res: Response) {
    await this.ready(req);
    const type = String(req.query.type || '');
    const q = String(req.query.q || '');
    const items = await searchEntities(req, type, q);
    res.json({ success: true, data: items });
  }

  async upload(req: Request, res: Response) {
    await this.ready(req);
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file?.buffer?.length) {
      throw new HttpException(400, 'file_required', 'Choose a file to upload');
    }
    const channelIdRaw = typeof req.body?.channelId === 'string' ? req.body.channelId.trim() : '';
    if (channelIdRaw) {
      await assertMember(channelIdRaw, req.user.id);
    }

    const originalName = file.originalname || 'file';
    const mimeType = file.mimetype || 'application/octet-stream';
    const safeName = sanitizeFilename(originalName);
    const filename = `${Date.now()}-${randomUUID()}-${safeName}`;

    let s3Key: string | null = null;
    let s3Bucket: string | null = null;
    let filePath = '';

    try {
      s3Bucket = getS3Bucket();
      s3Key = buildS3Key({ channelId: channelIdRaw || null, filename });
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
      channelId: channelIdRaw || null,
      kind: 'chat',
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

    let url = doc.path;
    if (doc.s3Key) {
      try {
        url = await createPresignedGetUrl(doc.s3Key, doc.s3Bucket);
      } catch {
        url = doc.path;
      }
    }

    res.status(201).json({
      success: true,
      data: {
        _id: doc._id.toString(),
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        size: doc.size,
        url,
      },
    });
  }

  async channelMembers(req: Request, res: Response) {
    await this.ready(req);
    const channel = await getChannelOrThrow(req.params.id);
    const member = await getMember(channel._id.toString(), req.user.id);
    if (!member && channel.type !== 'public') {
      throw new HttpException(403, 'forbidden', 'Not a member of this channel');
    }
    const rows = await ChatMember.find({ channelId: channel._id }).populate(
      'userId',
      'name email lastSeenAt avatarUploadId'
    );
    const avatars = await avatarUrlsByUserIds(
      rows.map((row) => String((row.userId as { _id?: unknown })?._id || ''))
    );
    res.json({
      success: true,
      data: rows.map((row) => {
        const u = row.userId as unknown as {
          _id: unknown;
          name: string;
          email: string;
          lastSeenAt?: Date;
        };
        const id = String(u._id);
        return {
          _id: id,
          name: u.name,
          email: u.email,
          lastSeenAt: u.lastSeenAt || null,
          lastReadAt: row.lastReadAt || null,
          role: row.role,
          avatarUrl: avatars.get(id) || '',
        };
      }),
    });
  }

  async callConfig(_req: Request, res: Response) {
    const url = (process.env.CALL_SERVER_PUBLIC_URL || process.env.VITE_CALL_URL || '').replace(/\/$/, '');
    res.json({
      success: true,
      data: {
        url,
        enabled: Boolean(url),
      },
    });
  }

  async startCall(req: Request, res: Response) {
    await this.ready(req);
    const kind = req.body?.kind === 'video' ? 'video' : req.body?.kind === 'audio' ? 'audio' : null;
    if (!kind) throw new HttpException(400, 'invalid_call', 'Choose audio or video');
    const callId =
      typeof req.body?.callId === 'string' && req.body.callId.trim().length >= 8
        ? req.body.callId.trim()
        : randomUUID();
    const data = await startChatCall({
      userId: req.user.id,
      callId,
      channelId: req.params.id,
      kind,
    });
    res.status(201).json({ success: true, data: { callId, ...data } });
  }

  async acceptCall(req: Request, res: Response) {
    await this.ready(req);
    acceptChatCall(req.user.id, req.params.callId);
    res.json({ success: true });
  }

  async rejectCall(req: Request, res: Response) {
    await this.ready(req);
    rejectChatCall(req.user.id, req.params.callId);
    res.json({ success: true });
  }

  async hangupCall(req: Request, res: Response) {
    await this.ready(req);
    hangupChatCall(req.user.id, req.params.callId);
    res.json({ success: true });
  }
}

export const chatController = new ChatController();
