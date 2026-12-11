import { HttpException } from '../../core/error-handlers/httpException';
import { logger } from '../../core/logger';
import { getChatIo } from '../Chat/chat.socket';
import { Notification } from '../Notifications/notification.model';
import { Upload } from '../Uploads/upload.model';
import { publicUploadUrl, avatarUrlForUploadId } from '../Users/avatar';
import { User } from '../Users/user.model';
import { FeedPost, type IFeedComment, type IFeedPost } from './feed.model';

export const FEED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
export const FEED_VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
export const FEED_MEDIA_TYPES = new Set([...FEED_IMAGE_TYPES, ...FEED_VIDEO_TYPES]);
export const AVATAR_TYPES = FEED_IMAGE_TYPES;
export const FEED_REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '😡', '🔥', '👏', '🎉'];

export type FeedAuthor = { _id: string; name: string; email: string; avatarUrl: string };

export type FeedPerson = {
  _id: string;
  name: string;
  email: string;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  postCount: number;
  createdAt: string;
};

export async function serializePerson(user: {
  _id: unknown;
  name: string;
  email: string;
  bio?: string | null;
  avatarUploadId?: unknown;
  coverUploadId?: unknown;
  createdAt: Date;
}): Promise<FeedPerson> {
  const [avatarUrl, coverUrl, postCount] = await Promise.all([
    avatarUrlForUploadId(user.avatarUploadId),
    avatarUrlForUploadId(user.coverUploadId),
    FeedPost.countDocuments({ authorId: user._id, deletedAt: null }),
  ]);
  return {
    _id: String(user._id),
    name: user.name,
    email: user.email,
    bio: user.bio || '',
    avatarUrl,
    coverUrl,
    postCount,
    createdAt: user.createdAt.toISOString(),
  };
}

export type FeedCommentRow = {
  _id: string;
  postId: string;
  authorId: FeedAuthor;
  body: string;
  parentId: string | null;
  deletedAt: Date | null;
  createdAt: Date;
  replies: FeedCommentRow[];
};

function authorJson(author: unknown): FeedAuthor {
  if (!author || typeof author !== 'object') {
    return { _id: '', name: 'Unknown', email: '', avatarUrl: '' };
  }
  const a = author as { _id?: unknown; name?: string; email?: string };
  return {
    _id: a._id ? String(a._id) : '',
    name: a.name || 'Unknown',
    email: a.email || '',
    avatarUrl: '',
  };
}

async function urlsByUploadIds(ids: string[]) {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, string>();
  if (!unique.length) return map;
  const uploads = await Upload.find({ _id: { $in: unique } }).lean();
  await Promise.all(
    uploads.map(async (u) => {
      map.set(u._id.toString(), await publicUploadUrl(u));
    })
  );
  return map;
}

export async function serializePosts(posts: Array<IFeedPost | Record<string, unknown>>) {
  const uploadIds: string[] = [];
  const normalized = posts.map((post) => {
    const json = (post as IFeedPost).toObject ? (post as IFeedPost).toObject() : (post as Record<string, unknown>);
    const author = json.authorId as { _id?: unknown; avatarUploadId?: unknown } | undefined;
    if (author?.avatarUploadId) uploadIds.push(String(author.avatarUploadId));
    for (const att of (json.attachments || []) as Array<{ uploadId: unknown }>) {
      uploadIds.push(String(att.uploadId));
    }
    return json;
  });
  const urls = await urlsByUploadIds(uploadIds);
  return normalized.map((json) => {
    const deleted = Boolean(json.deletedAt);
    const author = authorJson(json.authorId);
    const avatarId =
      json.authorId && typeof json.authorId === 'object'
        ? String((json.authorId as { avatarUploadId?: unknown }).avatarUploadId || '')
        : '';
    return {
      _id: String(json._id),
      authorId: { ...author, avatarUrl: avatarId ? urls.get(avatarId) || '' : '' },
      body: deleted ? '' : String(json.body || ''),
      attachments: deleted
        ? []
        : ((json.attachments || []) as Array<{ uploadId: unknown; mimeType: string; originalName: string }>).map(
            (att) => ({
              uploadId: String(att.uploadId),
              mimeType: att.mimeType,
              originalName: att.originalName,
              url: urls.get(String(att.uploadId)) || '',
            })
          ),
      commentCount: json.commentCount || 0,
      reactions: ((json.reactions || []) as Array<{ emoji: string; userIds?: unknown[] }>).map((r) => ({
        emoji: r.emoji,
        userIds: (r.userIds || []).map((id) => String(id)),
      })),
      deletedAt: json.deletedAt || null,
      createdAt: json.createdAt,
      updatedAt: json.updatedAt,
    };
  });
}

export async function resolveAttachments(userId: string, attachmentIds: string[]) {
  if (!attachmentIds.length) return [];
  const uploads = await Upload.find({
    _id: { $in: attachmentIds },
    uploadedBy: userId,
    kind: 'feed',
    status: 'completed',
  });
  if (uploads.length !== attachmentIds.length) {
    throw new HttpException(400, 'invalid_attachments', 'One or more attachments are invalid');
  }
  for (const u of uploads) {
    if (!FEED_MEDIA_TYPES.has(u.mimeType)) {
      throw new HttpException(400, 'invalid_type', 'Only photos and videos can be posted');
    }
  }
  return uploads.map((u) => ({
    uploadId: u._id,
    mimeType: u.mimeType,
    originalName: u.originalName,
  }));
}

export async function serializeComments(comments: IFeedComment[]) {
  const uploadIds = comments.map((c) => {
    const json = c.toObject ? c.toObject() : (c as unknown as Record<string, unknown>);
    const author = json.authorId as { avatarUploadId?: unknown } | undefined;
    return author?.avatarUploadId ? String(author.avatarUploadId) : '';
  });
  const urls = await urlsByUploadIds(uploadIds);
  const rows: FeedCommentRow[] = comments.map((comment) => {
    const json = comment.toObject ? comment.toObject() : (comment as unknown as Record<string, unknown>);
    const deleted = Boolean(json.deletedAt);
    const author = authorJson(json.authorId);
    const avatarId =
      json.authorId && typeof json.authorId === 'object'
        ? String((json.authorId as { avatarUploadId?: unknown }).avatarUploadId || '')
        : '';
    return {
      _id: String(json._id),
      postId: String(json.postId),
      authorId: { ...author, avatarUrl: avatarId ? urls.get(avatarId) || '' : '' },
      body: deleted ? '' : String(json.body || ''),
      parentId: json.parentId ? String(json.parentId) : null,
      deletedAt: (json.deletedAt as Date | null) || null,
      createdAt: json.createdAt as Date,
      replies: [],
    };
  });
  const byId = new Map(rows.map((row) => [row._id, row]));
  const top: FeedCommentRow[] = [];
  for (const row of rows) {
    if (row.parentId && byId.has(row.parentId) && !byId.get(row.parentId)!.parentId) {
      byId.get(row.parentId)!.replies.push(row);
    } else if (!row.parentId) {
      top.push(row);
    } else {
      top.push(row);
    }
  }
  return top;
}

export async function loadPost(id: string) {
  const post = await FeedPost.findById(id).populate('authorId', 'name email avatarUploadId');
  if (!post || post.deletedAt) throw new HttpException(404, 'not_found', 'Post not found');
  const [data] = await serializePosts([post]);
  return data;
}

export function isAdmin(roles?: string[]) {
  return Boolean(roles?.some((r) => r === 'admin' || r === 'super_admin'));
}

function snippet(text: string, fallback: string) {
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (!trimmed) return fallback;
  return trimmed.length > 140 ? `${trimmed.slice(0, 137)}…` : trimmed;
}

export async function notifyFeedStaff(opts: {
  actorId: string;
  actorName: string;
  title: string;
  body: string;
  postId: string;
  commentId?: string;
}) {
  try {
    const users = await User.find({
      deletedAt: null,
      isActive: true,
      _id: { $ne: opts.actorId },
    }).select('_id');
    if (!users.length) return;
    const link = `/feeds?post=${opts.postId}`;
    const body = snippet(opts.body, opts.commentId ? 'Left a comment' : 'Shared a photo or video');
    await Notification.insertMany(
      users.map((u) => ({
        userId: u._id,
        title: opts.title,
        body,
        link,
        read: false,
        meta: {
          kind: 'feed',
          postId: opts.postId,
          commentId: opts.commentId || null,
          actorId: opts.actorId,
          actorName: opts.actorName,
        },
      })),
      { ordered: false }
    );
    getChatIo()?.emit('feed:notify', {
      actorId: opts.actorId,
      actorName: opts.actorName,
      title: opts.title,
      body,
      postId: opts.postId,
      commentId: opts.commentId || null,
      link,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    logger.error(`Feed notify failed: ${(err as Error).message}`);
  }
}
