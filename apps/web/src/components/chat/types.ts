export type ChannelType = 'dm' | 'group' | 'public' | 'org';

export type ChatReceipt = 'sent' | 'delivered' | 'read';

export type ChatUser = {
  _id: string;
  id?: string;
  name: string;
  email: string;
  avatarUrl?: string;
  lastSeenAt?: string | null;
  lastReadAt?: string | null;
  online?: boolean;
  role?: string;
};

export type ChatEntity = {
  kind: 'job' | 'lead' | 'customer' | 'ticket' | 'user' | 'box_type' | 'serial';
  id: string;
  label: string;
  subtitle?: string;
  href?: string;
  extra?: Record<string, unknown>;
};

export type ChatAttachment = {
  uploadId: string;
  mimeType: string;
  originalName: string;
  url: string;
};

export type ChatReaction = {
  emoji: string;
  userIds: string[];
};

export type ChatMessage = {
  _id: string;
  channelId: string;
  authorId: ChatUser;
  body: string;
  parentId: string | null;
  attachments: ChatAttachment[];
  entities: ChatEntity[];
  mentions: string[];
  reactions: ChatReaction[];
  replyCount: number;
  editedAt?: string | null;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  channelName?: string;
  snippet?: string;
};

export type ChatChannel = {
  _id: string;
  type: ChannelType;
  name: string;
  topic: string;
  createdBy: string | null;
  lastMessageAt: string;
  lastPreview: string;
  joined: boolean;
  unreadCount: number;
  pinned?: boolean;
  archived?: boolean;
  otherUser: ChatUser | null;
};

export type ChatSyncData = {
  serverTime: string;
  channels: ChatChannel[];
  messages: ChatMessage[];
  thread: ChatMessage[];
  presence: { _id: string; lastSeenAt: string | null; lastReadAt?: string | null }[];
};

export const CHAT_UNREAD_CHANGED = 'dropv:chat-unread-changed';

export function emitChatUnreadChanged() {
  window.dispatchEvent(new Event(CHAT_UNREAD_CHANGED));
}

export function isOwnChatMessage(author: ChatUser | undefined, meId: string) {
  if (!author || !meId) return false;
  return author._id === meId || author.id === meId;
}

export function messageReceipt(
  message: ChatMessage,
  meId: string,
  members: ChatUser[]
): ChatReceipt | null {
  if (!isOwnChatMessage(message.authorId, meId)) return null;
  const created = new Date(message.createdAt).getTime();
  if (Number.isNaN(created)) return 'sent';
  const read = members.some((member) => {
    const id = member._id || member.id;
    if (!id || id === meId) return false;
    if (!member.lastReadAt) return false;
    const readAt = new Date(member.lastReadAt).getTime();
    return !Number.isNaN(readAt) && readAt >= created;
  });
  return read ? 'read' : 'delivered';
}

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '🎉', '👏', '👀'];

export const COMPOSER_EMOJIS = [
  '😀', '😃', '😄', '😁', '😊', '😍', '😘', '😂', '🤣', '😅',
  '😉', '😎', '🤩', '😇', '🙂', '🤗', '🤔', '😴', '😭', '😡',
  '👍', '👎', '👏', '🙌', '🙏', '💪', '❤️', '🧡', '💛', '💚',
  '💙', '💜', '🖤', '🤍', '💯', '🔥', '✨', '🎉', '🥳', '⭐',
];
