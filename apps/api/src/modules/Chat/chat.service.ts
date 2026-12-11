import mongoose from 'mongoose';
import { HttpException } from '../../core/error-handlers/httpException';
import { ChatChannel, ChatMember, ChatMessage, type IChatChannel, type IChatMessage } from './chat.model';
import { User } from '../Users/user.model';
import { Upload } from '../Uploads/upload.model';
import { createPresignedGetUrl } from '../Uploads/upload.s3';
import { avatarUrlsByUserIds } from '../Users/avatar';

const ONLINE_MS = 45_000;
const PREVIEW_LEN = 80;

export function dmKeyFor(a: string, b: string) {
  return [a, b].sort().join(':');
}

export async function touchPresence(userId: string) {
  await User.updateOne({ _id: userId }, { $set: { lastSeenAt: new Date() } });
}

export function isOnline(lastSeenAt?: Date | null) {
  if (!lastSeenAt) return false;
  return Date.now() - lastSeenAt.getTime() < ONLINE_MS;
}

export async function ensureGeneralChannel() {
  await ChatChannel.collection.dropIndex('type_1_dmKey_1').catch(() => undefined);
  let channel = await ChatChannel.findOne({ type: 'org' });
  if (!channel) {
    channel = await ChatChannel.create({
      type: 'org',
      name: 'general',
      topic: 'Company-wide chat',
      lastMessageAt: new Date(),
    });
  }
  return channel;
}

export async function ensureOrgMembership(userId: string) {
  const channel = await ensureGeneralChannel();
  await ChatMember.updateOne(
    { channelId: channel._id, userId },
    {
      $setOnInsert: {
        role: 'member',
        lastReadAt: new Date(),
        joinedAt: new Date(),
      },
    },
    { upsert: true }
  );

  const [memberCount, userCount] = await Promise.all([
    ChatMember.countDocuments({ channelId: channel._id }),
    User.countDocuments({ deletedAt: null, isActive: true }),
  ]);
  if (memberCount < userCount) {
    const users = await User.find({ deletedAt: null, isActive: true }).select('_id');
    const existing = await ChatMember.find({ channelId: channel._id }).select('userId');
    const have = new Set(existing.map((m) => m.userId.toString()));
    const missing = users.filter((u) => !have.has(u._id.toString()));
    if (missing.length) {
      await ChatMember.insertMany(
        missing.map((u) => ({
          channelId: channel._id,
          userId: u._id,
          role: 'member',
          lastReadAt: new Date(),
          joinedAt: new Date(),
        })),
        { ordered: false }
      ).catch(() => undefined);
    }
  }
  return channel;
}

export async function getMember(channelId: string, userId: string) {
  return ChatMember.findOne({ channelId, userId });
}

export async function assertMember(channelId: string, userId: string) {
  const member = await getMember(channelId, userId);
  if (!member) throw new HttpException(403, 'forbidden', 'Not a member of this channel');
  return member;
}

export async function getChannelOrThrow(channelId: string) {
  const channel = await ChatChannel.findById(channelId);
  if (!channel || channel.archivedAt) {
    throw new HttpException(404, 'not_found', 'Channel not found');
  }
  return channel;
}

export function previewFromParts(body: string, entityLabels: string[], attachmentCount: number) {
  const bits = [body.trim(), ...entityLabels];
  if (attachmentCount) bits.push(attachmentCount === 1 ? '1 file' : `${attachmentCount} files`);
  const text = bits.filter(Boolean).join(' · ') || 'New message';
  return text.length > PREVIEW_LEN ? `${text.slice(0, PREVIEW_LEN - 1)}…` : text;
}

export async function findOrCreateDm(me: string, otherId: string) {
  if (me === otherId) {
    throw new HttpException(400, 'invalid_dm', 'Cannot start a DM with yourself');
  }
  const other = await User.findOne({ _id: otherId, deletedAt: null, isActive: true }).select('_id name');
  if (!other) throw new HttpException(404, 'not_found', 'User not found');

  const dmKey = dmKeyFor(me, otherId);
  let channel = await ChatChannel.findOne({ type: 'dm', dmKey });
  if (!channel) {
    try {
      channel = await ChatChannel.create({
        type: 'dm',
        dmKey,
        createdBy: me,
        lastMessageAt: new Date(),
      });
      await ChatMember.insertMany([
        { channelId: channel._id, userId: me, role: 'member', lastReadAt: new Date() },
        { channelId: channel._id, userId: otherId, role: 'member', lastReadAt: new Date() },
      ]);
    } catch (err: any) {
      if (err?.code === 11000) {
        channel = await ChatChannel.findOne({ type: 'dm', dmKey });
      } else {
        throw err;
      }
    }
  }
  if (!channel) throw new HttpException(500, 'dm_failed', 'Could not open DM');
  await ChatMember.updateOne(
    { channelId: channel._id, userId: me },
    { $setOnInsert: { role: 'member', lastReadAt: new Date(), joinedAt: new Date() } },
    { upsert: true }
  );
  return channel;
}

async function attachmentUrls(messages: IChatMessage[]) {
  const ids = new Set<string>();
  for (const msg of messages) {
    for (const att of msg.attachments || []) {
      ids.add(att.uploadId.toString());
    }
  }
  if (!ids.size) return new Map<string, string>();
  const uploads = await Upload.find({ _id: { $in: [...ids] } });
  const map = new Map<string, string>();
  await Promise.all(
    uploads.map(async (u) => {
      let url = u.path || '';
      if (u.s3Key) {
        try {
          url = await createPresignedGetUrl(u.s3Key, u.s3Bucket);
        } catch {
          url = u.path || '';
        }
      }
      map.set(u._id.toString(), url);
    })
  );
  return map;
}

function authorJson(author: unknown, avatarUrl = '') {
  if (!author || typeof author !== 'object') return null;
  const a = author as { _id?: unknown; name?: string; email?: string; lastSeenAt?: Date };
  return {
    _id: a._id ? String(a._id) : '',
    name: a.name || 'Unknown',
    email: a.email || '',
    lastSeenAt: a.lastSeenAt || null,
    online: isOnline(a.lastSeenAt || null),
    avatarUrl,
  };
}

export async function serializeMessages(messages: IChatMessage[]) {
  const urls = await attachmentUrls(messages);
  const avatars = await avatarUrlsByUserIds(
    messages.map((msg) => {
      const a = msg.authorId as unknown as { _id?: unknown } | string;
      if (a && typeof a === 'object' && a._id) return String(a._id);
      return String(msg.authorId || '');
    })
  );
  return messages.map((msg) => {
    const json = msg.toObject ? msg.toObject() : (msg as unknown as Record<string, unknown>);
    const deleted = Boolean(json.deletedAt);
    const author = authorJson(json.authorId, '') || { _id: String(json.authorId), name: 'Unknown', email: '' };
    const authorId = author._id;
    return {
      _id: String(json._id),
      channelId: String(json.channelId),
      authorId: { ...author, avatarUrl: avatars.get(authorId) || '' },
      body: deleted ? '' : json.body,
      parentId: json.parentId ? String(json.parentId) : null,
      attachments: deleted
        ? []
        : (json.attachments || []).map((att: { uploadId: unknown; mimeType: string; originalName: string }) => ({
            uploadId: String(att.uploadId),
            mimeType: att.mimeType,
            originalName: att.originalName,
            url: urls.get(String(att.uploadId)) || '',
          })),
      entities: deleted ? [] : json.entities || [],
      mentions: (json.mentions || []).map((id: unknown) => String(id)),
      reactions: (json.reactions || []).map((r: { emoji: string; userIds: unknown[] }) => ({
        emoji: r.emoji,
        userIds: (r.userIds || []).map((id) => String(id)),
      })),
      replyCount: json.replyCount || 0,
      editedAt: json.editedAt || null,
      deletedAt: json.deletedAt || null,
      createdAt: json.createdAt,
      updatedAt: json.updatedAt,
    };
  });
}

export async function loadMessage(id: string) {
  const msg = await ChatMessage.findById(id).populate('authorId', 'name email lastSeenAt');
  if (!msg) throw new HttpException(404, 'not_found', 'Message not found');
  const [serialized] = await serializeMessages([msg]);
  return serialized;
}

async function unreadCountFor(channelId: mongoose.Types.ObjectId, userId: string, lastReadAt: Date) {
  return ChatMessage.countDocuments({
    channelId,
    parentId: null,
    deletedAt: null,
    authorId: { $ne: userId },
    createdAt: { $gt: lastReadAt },
  });
}

export async function serializeChannel(
  channel: IChatChannel,
  opts: {
    userId: string;
    member?: InstanceType<typeof ChatMember> | null;
    joined: boolean;
    otherUser?: { _id: string; name: string; email: string; lastSeenAt?: Date | null; avatarUrl?: string } | null;
  }
) {
  const lastReadAt = opts.member?.lastReadAt || new Date(0);
  const unreadCount = opts.joined ? await unreadCountFor(channel._id, opts.userId, lastReadAt) : 0;
  const displayName =
    opts.member?.nickname ||
    (channel.type === 'dm'
      ? opts.otherUser?.name || 'Direct message'
      : channel.name || (channel.type === 'org' ? 'general' : 'channel'));

  return {
    _id: channel._id.toString(),
    type: channel.type,
    name: displayName,
    topic: channel.topic || '',
    createdBy: channel.createdBy ? String(channel.createdBy) : null,
    lastMessageAt: channel.lastMessageAt,
    lastPreview: channel.lastPreview || '',
    joined: opts.joined,
    unreadCount,
    pinned: Boolean(opts.member?.pinnedAt),
    archived: Boolean(opts.member?.hiddenAt),
    otherUser: opts.otherUser
      ? {
          _id: opts.otherUser._id,
          name: opts.otherUser.name,
          email: opts.otherUser.email,
          lastSeenAt: opts.otherUser.lastSeenAt || null,
          online: isOnline(opts.otherUser.lastSeenAt || null),
          avatarUrl: opts.otherUser.avatarUrl || '',
        }
      : null,
  };
}

export async function listChannelsForUser(userId: string) {
  await ensureOrgMembership(userId);
  const memberships = await ChatMember.find({ userId });
  const memberByChannel = new Map(memberships.map((m) => [m.channelId.toString(), m]));
  const memberIds = memberships.map((m) => m.channelId);

  const [mine, publics] = await Promise.all([
    ChatChannel.find({ _id: { $in: memberIds }, archivedAt: null }).sort({ lastMessageAt: -1 }),
    ChatChannel.find({ type: 'public', archivedAt: null }).sort({ lastMessageAt: -1 }),
  ]);

  const seen = new Set<string>();
  const channels: IChatChannel[] = [];
  for (const ch of [...mine, ...publics]) {
    const id = ch._id.toString();
    if (seen.has(id)) continue;
    seen.add(id);
    channels.push(ch);
  }

  const dmOthers = new Map<string, string>();
  for (const ch of channels) {
    if (ch.type !== 'dm' || !ch.dmKey) continue;
    const [a, b] = ch.dmKey.split(':');
    const other = a === userId ? b : a;
    if (other) dmOthers.set(ch._id.toString(), other);
  }
  const otherUsers = await User.find({
    _id: { $in: [...new Set(dmOthers.values())] },
    deletedAt: null,
  }).select('_id name email lastSeenAt');
  const userMap = new Map(otherUsers.map((u) => [u._id.toString(), u]));
  const avatars = await avatarUrlsByUserIds([...userMap.keys()]);

  const items = await Promise.all(
    channels.map((ch) => {
      const member = memberByChannel.get(ch._id.toString()) || null;
      const otherId = dmOthers.get(ch._id.toString());
      const other = otherId ? userMap.get(otherId) : null;
      return serializeChannel(ch, {
        userId,
        member,
        joined: Boolean(member),
        otherUser: other
          ? {
              _id: other._id.toString(),
              name: other.name,
              email: other.email,
              lastSeenAt: other.lastSeenAt,
              avatarUrl: avatars.get(other._id.toString()) || '',
            }
          : null,
      });
    })
  );

  items.sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (b.pinned && !a.pinned) return 1;
    return new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime();
  });

  return items;
}

export async function totalUnread(userId: string) {
  await ensureOrgMembership(userId);
  const memberships = await ChatMember.find({ userId, hiddenAt: null });
  let total = 0;
  await Promise.all(
    memberships.map(async (m) => {
      total += await unreadCountFor(m.channelId, userId, m.lastReadAt);
    })
  );
  return total;
}

export async function markRead(channelId: string, userId: string, messageId?: string) {
  const member = await assertMember(channelId, userId);
  member.lastReadAt = new Date();
  if (messageId) member.lastReadMessageId = new mongoose.Types.ObjectId(messageId);
  await member.save();
  return member;
}

export async function resolveAttachments(userId: string, attachmentIds: string[]) {
  if (!attachmentIds.length) return [];
  const uploads = await Upload.find({
    _id: { $in: attachmentIds },
    uploadedBy: userId,
    status: 'completed',
  });
  if (uploads.length !== attachmentIds.length) {
    throw new HttpException(400, 'invalid_attachment', 'One or more attachments are invalid');
  }
  return uploads.map((u) => ({
    uploadId: u._id,
    mimeType: u.mimeType,
    originalName: u.originalName,
  }));
}

export async function bumpChannel(channel: IChatChannel, preview: string) {
  channel.lastMessageAt = new Date();
  channel.lastPreview = preview;
  await channel.save();
}
