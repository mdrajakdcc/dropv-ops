import mongoose, { Document, Schema } from 'mongoose';

export type IFeedAttachment = {
  uploadId: mongoose.Types.ObjectId;
  mimeType: string;
  originalName: string;
};

export type IFeedReaction = {
  emoji: string;
  userIds: mongoose.Types.ObjectId[];
};

export interface IFeedPost extends Document {
  _id: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  body: string;
  attachments: IFeedAttachment[];
  commentCount: number;
  reactions: IFeedReaction[];
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IFeedComment extends Document {
  _id: mongoose.Types.ObjectId;
  postId: mongoose.Types.ObjectId;
  authorId: mongoose.Types.ObjectId;
  body: string;
  parentId?: mongoose.Types.ObjectId | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const AttachmentSchema = new Schema<IFeedAttachment>(
  {
    uploadId: { type: Schema.Types.ObjectId, ref: 'Upload', required: true },
    mimeType: { type: String, required: true },
    originalName: { type: String, required: true },
  },
  { _id: false }
);

const FeedPostSchema = new Schema<IFeedPost>(
  {
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    body: { type: String, default: '', maxlength: 5000 },
    attachments: { type: [AttachmentSchema], default: [] },
    commentCount: { type: Number, default: 0 },
    reactions: [
      {
        emoji: { type: String, required: true },
        userIds: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      },
    ],
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

FeedPostSchema.index({ deletedAt: 1, createdAt: -1 });

const FeedCommentSchema = new Schema<IFeedComment>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'FeedPost', required: true, index: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: { type: String, required: true, trim: true, maxlength: 2000 },
    parentId: { type: Schema.Types.ObjectId, ref: 'FeedComment', default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

FeedCommentSchema.index({ postId: 1, createdAt: 1 });

export const FeedPost = mongoose.model<IFeedPost>('FeedPost', FeedPostSchema);
export const FeedComment = mongoose.model<IFeedComment>('FeedComment', FeedCommentSchema);
