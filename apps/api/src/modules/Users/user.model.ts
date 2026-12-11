import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcrypt';

export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  phone?: string | null;
  password: string;
  roleIds: mongoose.Types.ObjectId[];
  managerId?: mongoose.Types.ObjectId | null;
  isActive: boolean;
  lastSeenAt?: Date | null;
  bio?: string;
  avatarUploadId?: mongoose.Types.ObjectId | null;
  coverUploadId?: mongoose.Types.ObjectId | null;
  refreshToken?: string | null;
  createdBy?: mongoose.Types.ObjectId | null;
  updatedBy?: mongoose.Types.ObjectId | null;
  deletedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, trim: true, default: null },
    password: { type: String, required: true, minlength: 8, select: false },
    roleIds: [{ type: Schema.Types.ObjectId, ref: 'Role' }],
    managerId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    isActive: { type: Boolean, default: true },
    lastSeenAt: { type: Date, default: null },
    bio: { type: String, trim: true, maxlength: 300, default: '' },
    avatarUploadId: { type: Schema.Types.ObjectId, ref: 'Upload', default: null },
    coverUploadId: { type: Schema.Types.ObjectId, ref: 'Upload', default: null },
    refreshToken: { type: String, select: false, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform(_doc, ret) {
        delete (ret as any).password;
        delete (ret as any).refreshToken;
        delete (ret as any).__v;
        return ret;
      },
    },
  }
);

UserSchema.index({ managerId: 1 });

UserSchema.pre<IUser>('save', async function (next) {
  if (!this.isModified('password')) return next();
  const saltRounds = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);
  this.password = await bcrypt.hash(this.password, saltRounds);
  next();
});

UserSchema.methods.comparePassword = async function (candidate: string): Promise<boolean> {
  return bcrypt.compare(candidate, this.password);
};

export const User = mongoose.model<IUser>('User', UserSchema);
