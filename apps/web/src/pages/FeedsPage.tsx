import { FormEvent, memo, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, API_BASE, getAccessToken } from '../api';
import { useAuth } from '../auth';
import { toast } from '../components/Toast';
import { PersonLink } from '../components/PersonLink';
import { UserFace } from '../components/UserFace';
import { connectChatSocket, onChatEvent } from '../lib/chatSocket';

type FeedAuthor = { _id: string; name: string; email: string; avatarUrl?: string };
type FeedAttachment = { uploadId: string; mimeType: string; originalName: string; url: string };
type FeedReaction = { emoji: string; userIds: string[] };
type FeedPost = {
  _id: string;
  authorId: FeedAuthor;
  body: string;
  attachments: FeedAttachment[];
  commentCount: number;
  reactions?: FeedReaction[];
  createdAt: string;
};
type FeedComment = {
  _id: string;
  postId: string;
  authorId: FeedAuthor;
  body: string;
  parentId: string | null;
  createdAt: string;
  deletedAt?: string | null;
  replies: FeedComment[];
};
type FeedPerson = {
  _id: string;
  name: string;
  email: string;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  postCount: number;
  createdAt: string;
};
type FeedNotice = {
  _id: string;
  title: string;
  body: string;
  link: string;
  read: boolean;
  postId: string;
  commentId?: string | null;
  actorName?: string;
  createdAt: string;
};

const MAX_BYTES = 80 * 1024 * 1024;
const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime';
const FB_REACTIONS = [
  { emoji: '👍', name: 'Like', color: '#2078f4' },
  { emoji: '❤️', name: 'Love', color: '#f33e58' },
  { emoji: '😂', name: 'Haha', color: '#f7b125' },
  { emoji: '😮', name: 'Wow', color: '#f7b125' },
  { emoji: '😢', name: 'Sad', color: '#f7b125' },
  { emoji: '😡', name: 'Angry', color: '#e9710f' },
] as const;

async function uploadFile(path: string, file: File) {
  const token = getAccessToken();
  const body = new FormData();
  body.append('file', file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Upload failed');
  return data.data as { _id?: string; url?: string; mimeType?: string; originalName?: string; avatarUrl?: string; coverUrl?: string; name?: string; bio?: string };
}

function timeAgo(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return d.toLocaleDateString();
}

function withReaction(post: FeedPost, emoji: string, userId: string): FeedPost {
  const already = (post.reactions || []).some((r) => r.emoji === emoji && r.userIds.includes(userId));
  const reactions = (post.reactions || [])
    .map((r) => ({ ...r, userIds: r.userIds.filter((id) => id !== userId) }))
    .filter((r) => r.userIds.length);
  if (already) return { ...post, reactions };
  const idx = reactions.findIndex((r) => r.emoji === emoji);
  if (idx >= 0) reactions[idx] = { ...reactions[idx], userIds: [...reactions[idx].userIds, userId] };
  else reactions.push({ emoji, userIds: [userId] });
  return { ...post, reactions };
}

function myReactionEmoji(post: FeedPost, meId: string) {
  return (post.reactions || []).find((r) => r.userIds.includes(meId))?.emoji || '';
}

function reactionTotal(post: FeedPost) {
  return (post.reactions || []).reduce((n, r) => n + r.userIds.length, 0);
}

function topReactionEmojis(post: FeedPost) {
  return [...(post.reactions || [])]
    .filter((r) => r.userIds.length)
    .sort((a, b) => b.userIds.length - a.userIds.length)
    .slice(0, 3)
    .map((r) => r.emoji);
}

function LikeIcon({ filled }: { filled?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M14.5 9V5.5A2.5 2.5 0 0 0 12 3l-2.4 5.4A2 2 0 0 1 7.8 9.6H5.2A1.2 1.2 0 0 0 4 10.8v8a1.2 1.2 0 0 0 1.2 1.2h10.7a2.2 2.2 0 0 0 2.1-1.6l1.5-5.2A1.8 1.8 0 0 0 17.8 11H14.5Z"
        fill={filled ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M8 11v9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function CommentIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 11.5a7.5 7.5 0 0 1-3.2 6.1L18 21l-4.2-1.6A8.6 8.6 0 0 1 12 19.5 7.5 7.5 0 1 1 20 11.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ShareIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M14 7.5 20 4v16l-6-3.5H8.5A4.5 4.5 0 0 1 4 12"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path d="M4 12c2.6-3.4 5.6-5.2 9-5.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function FeedLikeControl({
  post,
  meId,
  onReact,
}: {
  post: FeedPost;
  meId: string;
  onReact: (emoji: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const showRef = useRef(0);
  const hideRef = useRef(0);
  const pressRef = useRef(0);
  const pressedOpen = useRef(false);
  const mine = myReactionEmoji(post, meId);
  const meta = FB_REACTIONS.find((r) => r.emoji === mine) || FB_REACTIONS[0];
  const active = Boolean(mine);

  function clearTimers() {
    window.clearTimeout(showRef.current);
    window.clearTimeout(hideRef.current);
    window.clearTimeout(pressRef.current);
  }

  useEffect(() => () => clearTimers(), []);

  return (
    <div
      className="feed-like-wrap"
      onMouseEnter={() => {
        window.clearTimeout(hideRef.current);
        showRef.current = window.setTimeout(() => setOpen(true), 420);
      }}
      onMouseLeave={() => {
        window.clearTimeout(showRef.current);
        hideRef.current = window.setTimeout(() => setOpen(false), 220);
      }}
    >
      {open && (
        <div className="feed-react-picker" role="menu" aria-label="Reactions">
          {FB_REACTIONS.map((r) => (
            <button
              key={r.emoji}
              type="button"
              role="menuitem"
              title={r.name}
              onClick={(e) => {
                e.stopPropagation();
                onReact(r.emoji);
                setOpen(false);
              }}
            >
              <span>{r.emoji}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className={`feed-action${active ? ' is-on' : ''}`}
        style={active ? { color: meta.color } : undefined}
        aria-pressed={active}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          pressRef.current = window.setTimeout(() => {
            pressedOpen.current = true;
            setOpen(true);
          }, 450);
        }}
        onPointerUp={() => window.clearTimeout(pressRef.current)}
        onPointerCancel={() => window.clearTimeout(pressRef.current)}
        onClick={() => {
          if (pressedOpen.current) {
            pressedOpen.current = false;
            return;
          }
          onReact(mine || '👍');
        }}
      >
        {active && mine !== '👍' ? <span className="feed-action-emoji">{mine}</span> : <LikeIcon filled={mine === '👍'} />}
        {active ? meta.name : 'Like'}
      </button>
    </div>
  );
}

const FeedImage = memo(function FeedImage({
  att,
  onOpen,
}: {
  att: FeedAttachment;
  onOpen: () => void;
}) {
  const ref = useRef<HTMLImageElement>(null);
  const [cropped, setCropped] = useState(false);

  return (
    <button type="button" className="feed-media-btn" onClick={onOpen} title="See full photo">
      <img
        ref={ref}
        className="feed-media"
        src={att.url}
        alt={att.originalName}
        loading="lazy"
        decoding="async"
        onLoad={() => {
          const el = ref.current;
          if (!el || !el.naturalWidth) return;
          setCropped(el.naturalWidth > el.clientWidth + 4 || el.naturalHeight > el.clientHeight + 4);
        }}
      />
      {cropped && <span className="feed-media-expand">See full photo</span>}
    </button>
  );
});

function Media({
  att,
  onOpenImage,
}: {
  att: FeedAttachment;
  onOpenImage?: () => void;
}) {
  if (att.mimeType.startsWith('video/')) {
    return <video className="feed-media" src={att.url} controls playsInline preload="metadata" />;
  }
  if (att.mimeType.startsWith('image/')) {
    return <FeedImage att={att} onOpen={onOpenImage || (() => undefined)} />;
  }
  return (
    <a className="feed-file" href={att.url} target="_blank" rel="noopener noreferrer">
      {att.originalName}
    </a>
  );
}

function clusterClass(count: number) {
  if (count <= 1) return 'count-1';
  if (count === 2) return 'count-2';
  if (count === 3) return 'count-3';
  if (count === 4) return 'count-4';
  return 'count-5';
}

function FeedImageCluster({
  images,
  onOpen,
}: {
  images: FeedAttachment[];
  onOpen: (index: number) => void;
}) {
  if (images.length === 1) {
    return <FeedImage att={images[0]} onOpen={() => onOpen(0)} />;
  }

  const shown = images.slice(0, 5);
  const extra = images.length - shown.length;

  return (
    <div className={`feed-cluster ${clusterClass(images.length)}`} role="group" aria-label={`${images.length} photos`}>
      {shown.map((att, i) => {
        const overlay = i === shown.length - 1 && extra > 0;
        return (
          <button
            key={att.uploadId}
            type="button"
            className="feed-cluster-cell"
            onClick={() => onOpen(i)}
            title={overlay ? `View all ${images.length} photos` : att.originalName}
          >
            <img src={att.url} alt={att.originalName} loading="lazy" decoding="async" />
            {overlay && <span className="feed-cluster-more">+{extra}</span>}
          </button>
        );
      })}
    </div>
  );
}

function PostAttachments({
  attachments,
  onOpenImage,
}: {
  attachments: FeedAttachment[];
  onOpenImage: (images: FeedAttachment[], index: number) => void;
}) {
  const images = attachments.filter((a) => a.mimeType.startsWith('image/'));
  const rest = attachments.filter((a) => !a.mimeType.startsWith('image/'));

  return (
    <>
      {images.length > 0 && (
        <FeedImageCluster
          images={images}
          onOpen={(index) => onOpenImage(images, index)}
        />
      )}
      {rest.map((att) => (
        <Media key={att.uploadId} att={att} />
      ))}
    </>
  );
}

function FeedLightbox({
  items,
  index,
  onClose,
  onIndex,
}: {
  items: FeedAttachment[];
  index: number;
  onClose: () => void;
  onIndex: (next: number) => void;
}) {
  const att = items[index];
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
      if (items.length < 2) return;
      if (e.key === 'ArrowRight') onIndex((index + 1) % items.length);
      if (e.key === 'ArrowLeft') onIndex((index - 1 + items.length) % items.length);
    }
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [index, items.length, onClose, onIndex]);

  function step(dir: number) {
    onIndex((index + dir + items.length) % items.length);
  }

  if (!att) return null;
  return (
    <div className="feed-lightbox" onClick={onClose} role="dialog" aria-modal="true" aria-label="Photo viewer">
      <button type="button" className="feed-lightbox-close" onClick={onClose} aria-label="Close">
        ×
      </button>
      {items.length > 1 && (
        <p className="feed-lightbox-count" aria-live="polite">
          {index + 1} / {items.length}
        </p>
      )}
      {items.length > 1 && (
        <button
          type="button"
          className="feed-lightbox-nav is-prev"
          onClick={(e) => {
            e.stopPropagation();
            step(-1);
          }}
          aria-label="Previous photo"
        >
          ‹
        </button>
      )}
      <img src={att.url} alt={att.originalName} onClick={(e) => e.stopPropagation()} />
      {items.length > 1 && (
        <button
          type="button"
          className="feed-lightbox-nav is-next"
          onClick={(e) => {
            e.stopPropagation();
            step(1);
          }}
          aria-label="Next photo"
        >
          ›
        </button>
      )}
      {items.length > 1 && (
        <div className="feed-lightbox-strip" onClick={(e) => e.stopPropagation()}>
          {items.map((item, i) => (
            <button
              key={item.uploadId}
              type="button"
              className={`feed-lightbox-thumb${i === index ? ' is-active' : ''}`}
              onClick={() => onIndex(i)}
              aria-label={`Photo ${i + 1}`}
              aria-current={i === index}
            >
              <img src={item.url} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CommentBlock({
  comment,
  meId,
  canModerate,
  onReply,
  onDelete,
}: {
  comment: FeedComment;
  meId: string;
  canModerate: boolean;
  onReply: (parent: FeedComment) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className={`feed-comment${comment.parentId ? ' is-reply' : ''}`}>
      <PersonLink id={comment.authorId._id} name={comment.authorId.name} src={comment.authorId.avatarUrl} size={28} />
      <div className="feed-comment-body">
        <PersonLink
          id={comment.authorId._id}
          name={comment.authorId.name}
          src={comment.authorId.avatarUrl}
          face={false}
          showName
          className="feed-author-name"
        />
        {comment.deletedAt ? <p className="muted">Comment deleted</p> : <p>{comment.body}</p>}
        <div className="feed-comment-meta">
          <span>{timeAgo(comment.createdAt)}</span>
          {!comment.parentId && !comment.deletedAt && (
            <button type="button" onClick={() => onReply(comment)}>
              Reply
            </button>
          )}
          {(comment.authorId._id === meId || canModerate) && !comment.deletedAt && (
            <button type="button" onClick={() => onDelete(comment._id)}>
              Delete
            </button>
          )}
        </div>
        {comment.replies?.map((reply) => (
          <CommentBlock
            key={reply._id}
            comment={reply}
            meId={meId}
            canModerate={canModerate}
            onReply={onReply}
            onDelete={onDelete}
          />
        ))}
      </div>
    </div>
  );
}

export function FeedsPage({ profileUserId }: { profileUserId?: string } = {}) {
  const { user, refreshMe } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const meId = user?.id || '';
  const canModerate = Boolean(user?.roles?.some((r) => r === 'admin' || r === 'super_admin'));
  const isOwnProfile = Boolean(profileUserId && meId && profileUserId === meId);
  const [person, setPerson] = useState<FeedPerson | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<{ localId: string; file: File; preview?: string; id?: string; mimeType?: string }[]>([]);
  const [posting, setPosting] = useState(false);
  const [openComments, setOpenComments] = useState<Record<string, FeedComment[]>>({});
  const [loadingComments, setLoadingComments] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<{ postId: string; parent: FeedComment } | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [hasMore, setHasMore] = useState(true);
  const [lightbox, setLightbox] = useState<{ items: FeedAttachment[]; index: number } | null>(null);
  const [notices, setNotices] = useState<FeedNotice[]>([]);
  const [unread, setUnread] = useState(0);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const notifyRef = useRef<HTMLDivElement>(null);
  const notifyOpenRef = useRef(false);
  notifyOpenRef.current = notifyOpen;
  const coverRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLInputElement>(null);
  const seenFeedEvents = useRef(new Set<string>());

  function takeFeedEvent(key: string) {
    if (seenFeedEvents.current.has(key)) return false;
    seenFeedEvents.current.add(key);
    return true;
  }

  const postsRef = useRef<FeedPost[]>([]);
  postsRef.current = posts;

  const load = useCallback(async (before?: string) => {
    const params = new URLSearchParams({ limit: '20' });
    if (before) params.set('before', before);
    if (profileUserId) params.set('authorId', profileUserId);
    const res = await api<{ data: FeedPost[] }>(`/feeds/posts?${params}`);
    const items = res.data || [];
    setHasMore(items.length >= 20);
    setPosts((prev) => (before ? [...prev, ...items.filter((p) => !prev.some((x) => x._id === p._id))] : items));
  }, [profileUserId]);

  const loadPerson = useCallback(async () => {
    if (!profileUserId) {
      setPerson(null);
      return;
    }
    const res = await api<{ data: FeedPerson }>(`/feeds/people/${profileUserId}`);
    setPerson(res.data);
  }, [profileUserId]);

  const applyPersonPatch = useCallback((data: Partial<FeedPerson> & { _id?: string; userId?: string }) => {
    const id = data._id || data.userId;
    if (!id) return;
    if (profileUserId === id) {
      setPerson((prev) => (prev ? { ...prev, ...data, _id: prev._id } : prev));
    }
    setPosts((prev) =>
      prev.map((p) =>
        p.authorId._id === id
          ? {
              ...p,
              authorId: {
                ...p.authorId,
                name: data.name || p.authorId.name,
                avatarUrl: data.avatarUrl ?? p.authorId.avatarUrl,
              },
            }
          : p
      )
    );
    setOpenComments((prev) => {
      const next: Record<string, FeedComment[]> = {};
      for (const [postId, comments] of Object.entries(prev)) {
        next[postId] = comments.map((c) => ({
          ...c,
          authorId:
            c.authorId._id === id
              ? { ...c.authorId, name: data.name || c.authorId.name, avatarUrl: data.avatarUrl ?? c.authorId.avatarUrl }
              : c.authorId,
          replies: (c.replies || []).map((r) => ({
            ...r,
            authorId:
              r.authorId._id === id
                ? { ...r.authorId, name: data.name || r.authorId.name, avatarUrl: data.avatarUrl ?? r.authorId.avatarUrl }
                : r.authorId,
          })),
        }));
      }
      return next;
    });
  }, [profileUserId]);

  const loadUnread = useCallback(async () => {
    try {
      const res = await api<{ data: { unreadCount: number } }>('/feeds/notifications?preview=1');
      setUnread(res.data?.unreadCount || 0);
    } catch {
      /* ignore */
    }
  }, []);

  const loadNotices = useCallback(async () => {
    try {
      const res = await api<{ data: { items: FeedNotice[]; unreadCount: number } }>('/feeds/notifications?limit=30');
      setNotices(res.data?.items || []);
      setUnread(res.data?.unreadCount || 0);
    } catch {
      /* ignore */
    }
  }, []);

  const focusPost = useCallback(async (postId: string, openCommentsForPost = false) => {
    if (!postId) return;
    if (!postsRef.current.some((p) => p._id === postId)) {
      try {
        const res = await api<{ data: FeedPost }>(`/feeds/posts/${postId}`);
        if (res.data) {
          setPosts((prev) => (prev.some((p) => p._id === res.data._id) ? prev : [res.data, ...prev]));
        }
      } catch {
        toast.error('That post is no longer available');
        return;
      }
    }
    window.setTimeout(() => {
      document.getElementById(`feed-post-${postId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    if (openCommentsForPost) {
      try {
        const res = await api<{ data: FeedComment[] }>(`/feeds/posts/${postId}/comments`);
        setOpenComments((prev) => ({ ...prev, [postId]: res.data || [] }));
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    load().catch((err) => toast.error(err.message || 'Failed to load feed'));
    loadUnread().catch(() => undefined);
    loadPerson().catch((err) => {
      if (profileUserId) toast.error(err.message || 'Profile not found');
    });
  }, [load, loadUnread, loadPerson, profileUserId]);

  useEffect(() => {
    const postId = searchParams.get('post');
    if (!postId) return;
    focusPost(postId, true).catch(() => undefined);
  }, [searchParams, focusPost]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (!notifyRef.current?.contains(e.target as Node)) setNotifyOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    connectChatSocket();
    const offs = [
      onChatEvent('feed:new', (payload) => {
        const post = (payload as { post?: FeedPost })?.post;
        if (!post) return;
        if (profileUserId && post.authorId?._id !== profileUserId) return;
        setPosts((prev) => (prev.some((p) => p._id === post._id) ? prev : [post, ...prev]));
        if (profileUserId && post.authorId?._id === profileUserId) {
          setPerson((prev) => (prev ? { ...prev, postCount: prev.postCount + 1 } : prev));
        }
      }),
      onChatEvent('feed:deleted', (payload) => {
        const postId = (payload as { postId?: string })?.postId;
        if (postId) setPosts((prev) => prev.filter((p) => p._id !== postId));
      }),
      onChatEvent('feed:comment', (payload) => {
        const data = payload as { postId?: string; comment?: FeedComment };
        if (!data.postId || !data.comment) return;
        const comment = data.comment;
        const firstTime = takeFeedEvent(`comment:${comment._id}`);
        setOpenComments((prev) => {
          if (!prev[data.postId!]) return prev;
          const list = prev[data.postId!];
          const exists = list.some((c) => c._id === comment._id || (c.replies || []).some((r) => r._id === comment._id));
          if (exists) return prev;
          if (comment.parentId) {
            return {
              ...prev,
              [data.postId!]: list.map((c) =>
                c._id === comment.parentId ? { ...c, replies: [...(c.replies || []), comment] } : c
              ),
            };
          }
          return { ...prev, [data.postId!]: [...list, { ...comment, replies: comment.replies || [] }] };
        });
        if (firstTime) {
          setPosts((prev) =>
            prev.map((p) => (p._id === data.postId ? { ...p, commentCount: (p.commentCount || 0) + 1 } : p))
          );
        }
      }),
      onChatEvent('feed:comment-deleted', (payload) => {
        const data = payload as { postId?: string; commentId?: string };
        if (!data.postId || !data.commentId) return;
        if (!takeFeedEvent(`comment-deleted:${data.commentId}`)) return;
        setOpenComments((prev) => {
          if (!prev[data.postId!]) return prev;
          return {
            ...prev,
            [data.postId!]: prev[data.postId!].map((c) => ({
              ...c,
              replies: (c.replies || []).map((r) =>
                r._id === data.commentId ? { ...r, body: '', deletedAt: r.deletedAt || new Date().toISOString() } : r
              ),
              body: c._id === data.commentId ? '' : c.body,
              deletedAt: c._id === data.commentId ? c.deletedAt || new Date().toISOString() : c.deletedAt,
            })),
          };
        });
        setPosts((prev) =>
          prev.map((p) =>
            p._id === data.postId ? { ...p, commentCount: Math.max(0, (p.commentCount || 0) - 1) } : p
          )
        );
      }),
      onChatEvent('feed:avatar', (payload) => {
        const data = payload as { userId?: string; avatarUrl?: string; name?: string };
        if (!data.userId) return;
        applyPersonPatch({ _id: data.userId, avatarUrl: data.avatarUrl || '', name: data.name });
        if (data.userId === meId) refreshMe().catch(() => undefined);
      }),
      onChatEvent('feed:profile', (payload) => {
        const data = payload as FeedPerson;
        if (!data?._id) return;
        applyPersonPatch(data);
        if (data._id === meId) refreshMe().catch(() => undefined);
      }),
      onChatEvent('feed:notify', (payload) => {
        const data = payload as { actorId?: string };
        if (data?.actorId === meId) return;
        loadUnread().catch(() => undefined);
        if (notifyOpenRef.current) loadNotices().catch(() => undefined);
      }),
      onChatEvent('feed:reaction', (payload) => {
        const post = (payload as { post?: FeedPost })?.post;
        if (!post?._id) return;
        setPosts((prev) => prev.map((p) => (p._id === post._id ? { ...p, reactions: post.reactions || [] } : p)));
      }),
    ];
    const id = window.setInterval(() => {
      loadUnread().catch(() => undefined);
    }, 30_000);
    return () => {
      for (const off of offs) off();
      window.clearInterval(id);
    };
  }, [applyPersonPatch, loadNotices, loadUnread, meId, profileUserId, refreshMe]);

  function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next = Array.from(list);
    for (const file of next) {
      if (file.size > MAX_BYTES) {
        toast.error(`${file.name} is larger than 80 MB`);
        continue;
      }
      const localId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
      setFiles((prev) => [...prev, { localId, file, preview, mimeType: file.type }]);
    }
  }

  async function publish(e: FormEvent) {
    e.preventDefault();
    if (!body.trim() && !files.length) return;
    setPosting(true);
    try {
      const attachmentIds: string[] = [];
      for (const item of files) {
        const uploaded = await uploadFile('/feeds/uploads', item.file);
        if (uploaded._id) attachmentIds.push(uploaded._id);
      }
      const res = await api<{ data: FeedPost }>('/feeds/posts', {
        method: 'POST',
        json: { body: body.trim(), attachmentIds },
      });
      setBody('');
      files.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
      setFiles([]);
      setPosts((prev) => (prev.some((p) => p._id === res.data._id) ? prev : [res.data, ...prev]));
    } catch (err: any) {
      toast.error(err.message || 'Could not post');
    } finally {
      setPosting(false);
    }
  }

  async function changeAvatar(file: File | undefined) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Profile photo must be under 8 MB');
      return;
    }
    try {
      const uploaded = await uploadFile('/feeds/avatar', file);
      await refreshMe();
      if (uploaded.avatarUrl) applyPersonPatch({ _id: meId, avatarUrl: uploaded.avatarUrl });
      toast.success('Profile photo updated');
    } catch (err: any) {
      toast.error(err.message || 'Could not update photo');
    }
  }

  async function changeCover(file: File | undefined) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      toast.error('Cover photo must be under 12 MB');
      return;
    }
    try {
      const uploaded = await uploadFile('/feeds/cover', file);
      if (uploaded.coverUrl) applyPersonPatch({ _id: meId, coverUrl: uploaded.coverUrl });
      toast.success('Cover photo updated');
    } catch (err: any) {
      toast.error(err.message || 'Could not update cover');
    }
  }

  async function saveProfile() {
    const name = editName.trim();
    if (name.length < 2) {
      toast.error('Name must be at least 2 characters');
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api<{ data: FeedPerson }>('/feeds/profile', {
        method: 'PATCH',
        json: { name, bio: editBio },
      });
      if (res.data) applyPersonPatch(res.data);
      await refreshMe();
      setEditOpen(false);
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error(err.message || 'Could not update profile');
    } finally {
      setSavingProfile(false);
    }
  }

  async function messagePerson() {
    if (!profileUserId || isOwnProfile) return;
    try {
      const res = await api<{ data: { _id: string } }>('/chat/dms', { method: 'POST', json: { userId: profileUserId } });
      if (res.data?._id) navigate(`/chat/${res.data._id}`);
    } catch (err: any) {
      toast.error(err.message || 'Could not open chat');
    }
  }

  async function reactToPost(post: FeedPost, emoji: string) {
    if (!meId) return;
    setPosts((prev) => prev.map((p) => (p._id === post._id ? withReaction(p, emoji, meId) : p)));
    try {
      const res = await api<{ data: FeedPost }>(`/feeds/posts/${post._id}/reactions`, {
        method: 'POST',
        json: { emoji },
      });
      if (res.data) {
        setPosts((prev) => prev.map((p) => (p._id === post._id ? { ...p, reactions: res.data.reactions || [] } : p)));
      }
    } catch (err: any) {
      setPosts((prev) => prev.map((p) => (p._id === post._id ? post : p)));
      toast.error(err.message || 'Could not react');
    }
  }

  async function sharePost(post: FeedPost) {
    const url = `${window.location.origin}/feeds?post=${encodeURIComponent(post._id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'TeemBOOK', text: post.body?.slice(0, 140) || 'TeemBOOK post', url });
        return;
      }
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy link');
    }
  }

  async function showComments(post: FeedPost, focus = false) {
    if (!openComments[post._id]) {
      await toggleComments(post);
    }
    if (focus) {
      window.setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>(`#feed-post-${post._id} .feed-comment-form input`);
        input?.focus();
      }, 40);
    }
  }

  async function toggleComments(post: FeedPost) {
    if (openComments[post._id]) {
      setOpenComments((prev) => {
        const next = { ...prev };
        delete next[post._id];
        return next;
      });
      return;
    }
    setLoadingComments(post._id);
    try {
      const res = await api<{ data: FeedComment[] }>(`/feeds/posts/${post._id}/comments`);
      setOpenComments((prev) => ({ ...prev, [post._id]: res.data || [] }));
    } catch (err: any) {
      toast.error(err.message || 'Could not load comments');
    } finally {
      setLoadingComments(null);
    }
  }

  async function sendComment(postId: string) {
    const text = commentDraft.trim();
    if (!text) return;
    try {
      const res = await api<{ data: FeedComment }>(`/feeds/posts/${postId}/comments`, {
        method: 'POST',
        json: { body: text, parentId: replyTo?.postId === postId ? replyTo.parent._id : undefined },
      });
      setCommentDraft('');
      const created = { ...res.data, replies: res.data.replies || [] };
      const firstTime = takeFeedEvent(`comment:${created._id}`);
      setOpenComments((prev) => {
        const list = prev[postId] || [];
        const exists = list.some((c) => c._id === created._id || (c.replies || []).some((r) => r._id === created._id));
        if (exists) return prev;
        if (created.parentId) {
          return {
            ...prev,
            [postId]: list.map((c) =>
              c._id === created.parentId ? { ...c, replies: [...(c.replies || []), created] } : c
            ),
          };
        }
        return { ...prev, [postId]: [...list, created] };
      });
      if (firstTime) {
        setPosts((prev) => prev.map((p) => (p._id === postId ? { ...p, commentCount: (p.commentCount || 0) + 1 } : p)));
      }
      setReplyTo(null);
    } catch (err: any) {
      toast.error(err.message || 'Could not comment');
    }
  }

  async function deletePost(id: string) {
    if (!window.confirm('Delete this post?')) return;
    try {
      await api(`/feeds/posts/${id}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p._id !== id));
    } catch (err: any) {
      toast.error(err.message || 'Could not delete');
    }
  }

  async function deleteComment(postId: string, id: string) {
    try {
      await api(`/feeds/comments/${id}`, { method: 'DELETE' });
      const firstTime = takeFeedEvent(`comment-deleted:${id}`);
      setOpenComments((prev) => ({
        ...prev,
        [postId]: (prev[postId] || [])
          .map((c) => ({
            ...c,
            replies: (c.replies || []).filter((r) => r._id !== id),
            body: c._id === id ? '' : c.body,
            deletedAt: c._id === id ? new Date().toISOString() : c.deletedAt,
          }))
          .filter((c) => c._id !== id || c.replies.length),
      }));
      if (firstTime) {
        setPosts((prev) =>
          prev.map((p) => (p._id === postId ? { ...p, commentCount: Math.max(0, (p.commentCount || 0) - 1) } : p))
        );
      }
    } catch (err: any) {
      toast.error(err.message || 'Could not delete comment');
    }
  }

  async function openNotice(notice: FeedNotice) {
    setNotifyOpen(false);
    if (!notice.read && !notice._id.startsWith('live-')) {
      try {
        await api(`/feeds/notifications/${notice._id}/read`, { method: 'POST' });
      } catch {
        /* ignore */
      }
    }
    setNotices((prev) => prev.map((n) => (n._id === notice._id ? { ...n, read: true } : n)));
    setUnread((n) => Math.max(0, n - (notice.read ? 0 : 1)));
    setSearchParams(notice.postId ? { post: notice.postId } : {}, { replace: true });
    await focusPost(notice.postId, Boolean(notice.commentId));
  }

  async function markAllNoticesRead() {
    try {
      await api('/feeds/notifications/read-all', { method: 'POST' });
    } catch {
      /* ignore */
    }
    setNotices((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }

  return (
    <div className={`feeds-page${profileUserId ? ' is-profile' : ''}`}>
      {!profileUserId && (
      <div className="feed-topbar">
        <strong>TeemBOOK</strong>
        <div className="feed-notify-wrap" ref={notifyRef}>
          <button
            type="button"
            className="feed-bell"
            aria-label="Notifications"
            onClick={() => {
              setNotifyOpen((v) => !v);
              if (!notifyOpen) loadNotices().catch(() => undefined);
            }}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 18.5a3 3 0 0 1-6 0M6.2 9.8a5.8 5.8 0 1 1 11.6 0c0 3.2.9 4.6 1.5 5.7.3.5-.1 1.2-.7 1.2H5.4c-.6 0-1-.7-.7-1.2.6-1.1 1.5-2.5 1.5-5.7Z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {unread > 0 && <span className="feed-bell-badge">{unread > 99 ? '99+' : unread}</span>}
          </button>
          {notifyOpen && (
            <div className="feed-notify-panel" role="dialog" aria-label="TeemBOOK notifications">
              <header>
                <h3>Notifications</h3>
                {unread > 0 && (
                  <button type="button" onClick={() => markAllNoticesRead()}>
                    Mark all read
                  </button>
                )}
              </header>
              {notices.length === 0 && <p className="muted">No notifications yet.</p>}
              {notices.map((n) => (
                <button
                  key={n._id}
                  type="button"
                  className={`feed-notify-item${n.read ? '' : ' is-unread'}`}
                  onClick={() => openNotice(n)}
                >
                  <strong>{n.title}</strong>
                  {n.body && <span>{n.body}</span>}
                  <time dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      )}
      {profileUserId && (
        <section className="profile-hero">
          <div
            className="profile-cover"
            style={person?.coverUrl ? { backgroundImage: `url(${person.coverUrl})` } : undefined}
          >
            {isOwnProfile && (
              <button type="button" className="profile-cover-edit" onClick={() => coverRef.current?.click()}>
                Edit cover
              </button>
            )}
          </div>
          <div className="profile-hero-main">
            <div className="profile-avatar-wrap">
              <UserFace name={person?.name || 'User'} src={person?.avatarUrl} size={168} className="profile-avatar" />
              {isOwnProfile && (
                <button
                  type="button"
                  className="profile-avatar-edit"
                  onClick={() => avatarRef.current?.click()}
                  title="Change profile photo"
                >
                  📷
                </button>
              )}
            </div>
            <div className="profile-hero-copy">
              <h1>{person?.name || 'Profile'}</h1>
              {person?.bio ? <p className="profile-bio">{person.bio}</p> : null}
              <p className="muted">
                {person?.postCount || 0} {(person?.postCount || 0) === 1 ? 'post' : 'posts'}
              </p>
            </div>
            <div className="profile-hero-actions">
              {isOwnProfile ? (
                <button
                  type="button"
                  className="btn-compact"
                  onClick={() => {
                    setEditName(person?.name || user?.name || '');
                    setEditBio(person?.bio || user?.bio || '');
                    setEditOpen(true);
                  }}
                >
                  Edit profile
                </button>
              ) : (
                <button type="button" className="btn-compact" onClick={() => messagePerson()}>
                  Message
                </button>
              )}
              <Link to="/feeds" className="secondary btn-compact profile-back">
                TeemBOOK
              </Link>
            </div>
          </div>
          <div className="profile-tabs">
            <span className="is-on">Posts</span>
          </div>
        </section>
      )}
      <div className="feeds-col">
        {(!profileUserId || isOwnProfile) && (
        <form className="feed-composer" onSubmit={publish}>
          <div className="feed-composer-top">
            <Link to={`/profile/${meId}`} className="feed-avatar-btn" title="Your profile">
              <UserFace name={user?.name || 'You'} src={user?.avatarUrl} size={44} />
            </Link>
            <textarea
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={`What's happening, ${user?.name?.split(' ')[0] || 'there'}?`}
            />
          </div>
          {files.length > 0 && (
            <div className="feed-previews">
              {files.map((f) => (
                <div key={f.localId} className="feed-preview">
                  {f.preview ? (
                    <img
                      src={f.preview}
                      alt=""
                      onClick={() =>
                        setLightbox({
                          items: [{ uploadId: f.localId, mimeType: f.mimeType || 'image/jpeg', originalName: f.file.name, url: f.preview! }],
                          index: 0,
                        })
                      }
                    />
                  ) : (
                    <span>{f.file.name}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (f.preview) URL.revokeObjectURL(f.preview);
                      setFiles((prev) => prev.filter((x) => x.localId !== f.localId));
                    }}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="feed-composer-actions">
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT}
              multiple
              hidden
              onChange={(e) => {
                addFiles(e.target.files);
                e.target.value = '';
              }}
            />
            <button type="button" className="secondary btn-compact" onClick={() => fileRef.current?.click()}>
              Photo / video
            </button>
            <button type="submit" className="btn-compact" disabled={posting || (!body.trim() && !files.length)}>
              {posting ? 'Posting…' : 'Post'}
            </button>
          </div>
        </form>
        )}
        <input ref={coverRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={(e) => { changeCover(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={avatarRef} type="file" accept="image/jpeg,image/png,image/gif,image/webp" hidden onChange={(e) => { changeAvatar(e.target.files?.[0]); e.target.value = ''; }} />

        {posts.map((post) => (
          <article
            key={post._id}
            id={`feed-post-${post._id}`}
            className={`feed-card${searchParams.get('post') === post._id ? ' is-target' : ''}`}
          >
            <header className="feed-card-head">
              <PersonLink id={post.authorId._id} name={post.authorId.name} src={post.authorId.avatarUrl} size={40} />
              <div>
                <PersonLink
                  id={post.authorId._id}
                  name={post.authorId.name}
                  src={post.authorId.avatarUrl}
                  face={false}
                  showName
                  className="feed-author-name"
                />
                <p className="muted">{timeAgo(post.createdAt)}</p>
              </div>
              {(post.authorId._id === meId || canModerate) && (
                <button type="button" className="secondary btn-compact" onClick={() => deletePost(post._id)}>
                  Delete
                </button>
              )}
            </header>
            {post.body && <p className="feed-body">{post.body}</p>}
            {post.attachments?.length > 0 && (
              <PostAttachments
                attachments={post.attachments}
                onOpenImage={(images, index) => setLightbox({ items: images, index })}
              />
            )}
            <footer className="feed-card-foot">
              {(reactionTotal(post) > 0 || post.commentCount > 0) && (
                <div className="feed-stats">
                  {reactionTotal(post) > 0 && (
                    <span className="feed-stats-left">
                      <span className="feed-react-stack">
                        {topReactionEmojis(post).map((emoji) => (
                          <span key={emoji} className="feed-react-dot">
                            {emoji}
                          </span>
                        ))}
                      </span>
                      <span>{reactionTotal(post)}</span>
                    </span>
                  )}
                  {post.commentCount > 0 && (
                    <button type="button" className="feed-stats-comments" onClick={() => showComments(post)}>
                      {post.commentCount} {post.commentCount === 1 ? 'Comment' : 'Comments'}
                    </button>
                  )}
                </div>
              )}
              <div className="feed-actions">
                <FeedLikeControl post={post} meId={meId} onReact={(emoji) => reactToPost(post, emoji)} />
                <button type="button" className="feed-action" onClick={() => showComments(post, true)}>
                  <CommentIcon />
                  Comment
                </button>
                <button type="button" className="feed-action" onClick={() => sharePost(post)}>
                  <ShareIcon />
                  Share
                </button>
              </div>
            </footer>
            {loadingComments === post._id && <p className="muted">Loading comments…</p>}
            {openComments[post._id] && (
              <div className="feed-comments">
                {openComments[post._id].map((c) => (
                  <CommentBlock
                    key={c._id}
                    comment={c}
                    meId={meId}
                    canModerate={canModerate}
                    onReply={(parent) => {
                      setReplyTo({ postId: post._id, parent });
                      setCommentDraft('');
                    }}
                    onDelete={(id) => deleteComment(post._id, id)}
                  />
                ))}
                <form
                  className="feed-comment-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendComment(post._id);
                  }}
                >
                  {replyTo?.postId === post._id && (
                    <p className="muted">
                      Replying to {replyTo.parent.authorId.name}{' '}
                      <button type="button" onClick={() => setReplyTo(null)}>
                        cancel
                      </button>
                    </p>
                  )}
                  <input
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder={replyTo?.postId === post._id ? `Reply to ${replyTo.parent.authorId.name}` : 'Write a comment'}
                  />
                  <button type="submit" className="btn-compact">
                    Send
                  </button>
                </form>
              </div>
            )}
          </article>
        ))}

        {hasMore && posts.length > 0 && (
          <button
            type="button"
            className="secondary btn-compact feed-more"
            onClick={() => load(posts[posts.length - 1]?.createdAt).catch((err) => toast.error(err.message))}
          >
            Load older posts
          </button>
        )}
        {!posts.length && (
          <p className="feed-empty">
            {profileUserId ? 'No posts on this profile yet.' : 'No posts yet. Be the first to share something.'}
          </p>
        )}
      </div>
      {editOpen && (
        <div className="profile-edit-overlay" onClick={() => setEditOpen(false)} role="presentation">
          <form
            className="profile-edit-card"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              saveProfile();
            }}
          >
            <h2>Edit profile</h2>
            <label>
              Name
              <input value={editName} onChange={(e) => setEditName(e.target.value)} maxLength={100} required />
            </label>
            <label>
              Bio
              <textarea value={editBio} onChange={(e) => setEditBio(e.target.value)} maxLength={300} rows={4} />
            </label>
            <div className="profile-edit-actions">
              <button type="button" className="secondary btn-compact" onClick={() => setEditOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-compact" disabled={savingProfile}>
                {savingProfile ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}
      {lightbox && (
        <FeedLightbox
          items={lightbox.items}
          index={lightbox.index}
          onClose={() => setLightbox(null)}
          onIndex={(index) => setLightbox((cur) => (cur ? { ...cur, index } : cur))}
        />
      )}
    </div>
  );
}
