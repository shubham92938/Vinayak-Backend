import { newId } from '../../common/utils/id.js';
import mongoose, { Schema, Model, Document } from 'mongoose';
import { baseGlobalFields } from '../../common/models/base.js';
import { ImageMetaSchema } from '../../common/models/image.js';
import { WRITE_HOOKS } from '../../common/cache/ttl-cache.js';
import { userAuthCache } from './auth-cache.js';

export interface IUser extends Document {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  status: 'active' | 'inactive' | 'suspended';
  firmId: string | null;
  firmAccessIds: string[];
  permissions: string[];
  dataPermissions: Record<string, string[]>;
  firmPermissions: Record<string, string[]>;
  avatar?: any;
  lastLoginAt?: Date | null;
  passwordChangedAt?: Date | null;
  resetPasswordToken?: string | null;
  resetPasswordExpires?: Date | null;
  emailVerificationToken?: string | null;
  emailVerified?: boolean;
  createdAt: Date;
  updatedAt: Date;
  isDeleted: boolean;
  deletedAt: Date | null;
}

const userSchema = new Schema<IUser>(
  {
    _id: { type: String, default: newId } as any,
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, required: true },
    status: { type: String, enum: ['active', 'inactive', 'suspended'], default: 'active' },
    firmId: { type: String, default: null, index: true },
    firmAccessIds: { type: [String], default: [] },
    permissions: { type: [String], default: [] },
    dataPermissions: { type: Schema.Types.Mixed, default: {} },
    firmPermissions: { type: Schema.Types.Mixed, default: {} },
    avatar: { type: ImageMetaSchema, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    // Secrets are stored hashed and never selected by default.
    resetPasswordToken: { type: String, default: null, select: false },
    resetPasswordExpires: { type: Date, default: null, select: false },
    emailVerificationToken: { type: String, default: null, select: false },
    emailVerified: { type: Boolean, default: false },
    ...baseGlobalFields,
  },
  { timestamps: true },
);

userSchema.index({ firmId: 1, role: 1 });
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ firmAccessIds: 1 });
userSchema.index({ resetPasswordToken: 1 }, { sparse: true });

// Any write to users invalidates the cached auth contexts (role, permissions, status, password).
for (const hook of WRITE_HOOKS) userSchema.post(hook as any, () => userAuthCache.clear());
userSchema.post('insertMany', () => userAuthCache.clear());

export const UserModel: Model<IUser> = mongoose.models.User || mongoose.model<IUser>('User', userSchema);
