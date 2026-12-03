/**
 * Create or update a platform super admin: a user that belongs to NO firm
 * but can open every firm. Non-destructive: firm data and other users are
 * never touched.
 */
import { hashPassword } from '../modules/auth/services/password.service.js';
import { revokeAllUserTokens } from '../modules/auth/services/jwt.service.js';
import { defaultPermissionsForRole } from '../common/permissions/index.js';
import { UserModel } from '../modules/users/user.model.js';

export interface SuperAdminInput {
  email: string;
  password: string;
  name?: string;
}

export interface SuperAdminResult {
  id: string;
  email: string;
  created: boolean;
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function upsertSuperAdmin(input: SuperAdminInput): Promise<SuperAdminResult> {
  const email = String(input.email ?? '').trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Error('A valid super admin email is required');
  if (!input.password || input.password.length < 6) throw new Error('Super admin password must be at least 6 characters');

  const existing = await UserModel.findOne({ email });
  if (existing && existing.role !== 'super_admin' && !existing.isDeleted) {
    // Never silently promote a firm user: that login would start seeing every firm.
    throw new Error(
      `${email} is already a ${existing.role} user. Use a different email for the super admin so the firm login keeps seeing only its own firm.`,
    );
  }

  const passwordHash = await hashPassword(input.password);
  const name = input.name?.trim() || existing?.name || 'Super Admin';
  const fields = {
    name,
    email,
    passwordHash,
    role: 'super_admin',
    status: 'active' as const,
    firmId: null,
    firmAccessIds: ['*'],
    permissions: defaultPermissionsForRole('super_admin'),
    firmPermissions: {},
    dataPermissions: {},
    emailVerified: true,
    isDeleted: false,
    deletedAt: null,
    updatedBy: 'system',
  };

  if (existing) {
    existing.set({ ...fields, passwordChangedAt: new Date() });
    await existing.save();
    await revokeAllUserTokens(String(existing._id));
    return { id: String(existing._id), email, created: false };
  }

  const user = await UserModel.create({ ...fields, createdBy: 'system' });
  return { id: String(user._id), email, created: true };
}
