import mongoose, { Document, Schema } from 'mongoose';

export const CHANNEL_TYPES = ['dm', 'group', 'public', 'org'] as const;
export type ChannelType = (typeof CHANNEL_TYPES)[number];

export const MEMBER_ROLES = ['owner', 'member'] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const ENTITY_KINDS = [
  'job',
  'lead',
  'customer',
  'ticket',
  'user',
  'box_type',
  'serial',
] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];

export interface IChatEntity {
  kind: EntityKind;
  id: string;
  label: string;
  subtitle?: string;
  href?: string;
  extra?: Record<string, unknown>;
}

export interface IChatAttachment {
  uploadId: mongoose.Types.ObjectId;
  mimeType: string;
  originalName: string;
}

export interface IChatReaction {
  emoji: string;
  userIds: mongoose.Types.ObjectId[];
}

export interface IChatChannel extends Document {
  _id: mongoose.Types.ObjectId;
  type: ChannelType;
  name?: string | null;
  topic?: string | null;
  createdBy?: mongoose.Types.ObjectId | null;
  dmKey?: string | null;
  lastMessageAt: Date;
  lastPreview?: string | null;
  archivedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IChatMember extends Document {
  _id: mongoose.Types.ObjectId;
  channelId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  role: MemberRole;
  lastReadAt: Date;
  lastReadMessageId?: mongoose.Types.ObjectId | null;
  joinedAt: Date;
  pinnedAt?: Date | null;
  hiddenAt?: Date | null;
  nickname?: string | null;
}

export interface IChatMessage extends Document {
  _id: mongoose.Types.ObjectId;
  channelId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  body: string;
  parentId?: mongoose.Types.ObjectId | null;
  attachments: IChatAttachment[];
  entities: IChatEntity[];
  mentions: mongoose.Types.ObjectId[];
  reactions: IChatReaction[];
  replyCount: number;
  editedAt?: Date | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ChannelSchema = new Schema<IChatChannel>(
  {
    type: { type: String, enum: CHANNEL_TYPES, required: true },
    name: { type: String, trim: true, default: null },
    topic: { type: String, trim: true, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dmKey: { type: String },
    lastMessageAt: { type: Date, default: Date.now },
    lastPreview: { type: String, default: null },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

ChannelSchema.index({ dmKey: 1 }, { unique: true, sparse: true });
ChannelSchema.index({ lastMessageAt: -1 });
ChannelSchema.index({ type: 1, name: 1 });

const MemberSchema = new Schema<IChatMember>(
  {
    channelId: { type: Schema.Types.ObjectId, ref: 'ChatChannel', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: MEMBER_ROLES, default: 'member' },
    lastReadAt: { type: Date, default: Date.now },
    lastReadMessageId: { type: Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
    joinedAt: { type: Date, default: Date.now },
    pinnedAt: { type: Date, default: null },
    hiddenAt: { type: Date, default: null },
    nickname: { type: String, trim: true, default: null },
  },
  { timestamps: false }
);

MemberSchema.index({ userId: 1, channelId: 1 }, { unique: true });
MemberSchema.index({ channelId: 1 });

const MessageSchema = new Schema<IChatMessage>(
  {
    channelId: { type: Schema.Types.ObjectId, ref: 'ChatChannel', required: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, default: '' },
    parentId: { type: Schema.Types.ObjectId, ref: 'ChatMessage', default: null },
    attachments: [
      {
        uploadId: { type: Schema.Types.ObjectId, ref: 'Upload', required: true },
        mimeType: { type: String, required: true },
        originalName: { type: String, required: true },
      },
    ],
    entities: [
      {
        kind: { type: String, enum: ENTITY_KINDS, required: true },
        id: { type: String, required: true },
        label: { type: String, required: true },
        subtitle: { type: String, default: '' },
        href: { type: String, default: '' },
        extra: { type: Schema.Types.Mixed, default: {} },
      },
    ],
    mentions: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    reactions: [
      {
        emoji: { type: String, required: true },
        userIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      },
    ],
    replyCount: { type: Number, default: 0, min: 0 },
    editedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

MessageSchema.index({ channelId: 1, parentId: 1, createdAt: -1 });
MessageSchema.index({ channelId: 1, updatedAt: -1 });
MessageSchema.index({ body: 'text' });

export const ChatChannel = mongoose.model<IChatChannel>('ChatChannel', ChannelSchema);
export const ChatMember = mongoose.model<IChatMember>('ChatMember', MemberSchema);
export const ChatMessage = mongoose.model<IChatMessage>('ChatMessage', MessageSchema);
