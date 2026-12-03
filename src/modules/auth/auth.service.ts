import crypto from 'crypto';
import { Request, Response } from 'express';
import { AppError } from '../../common/http/errors.js';
import { AuthUser, defaultPermissionsForRole, ROLES } from '../../common/permissions/index.js';
import { accessibleFirmIds, createUser, getUserAuthContext, toAuthUser } from '../users/user.service.js';
import { userRepository } from '../users/user.repository.js';
import {
  signAccessToken,
  createRefreshToken,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserTokens,
  refreshCookieOptions,
  REFRESH_COOKIE,
} from './services/jwt.service.js';
import { verifyPassword, hashPassword, needsRehash } from './services/password.service.js';
import { FirmModel } from '../firms/firm.model.js';
import { UserModel } from '../users/user.model.js';

async function accessibleFirms(user: AuthUser) {
  const ids = accessibleFirmIds(user);
  const filter: any = { isDeleted: false, status: 'active' };
  if (ids[0] !== '*') filter._id = { $in: ids };
  const firms = await FirmModel.find(filter).select('name code city');
  return firms.map((f: any) => ({ id: String(f._id), name: f.name, code: f.code, city: f.city }));
}

export function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions());
}

/**
 * Public self-registration. The client can never choose a role or firm:
 * new accounts are `viewer`s with no firm access until a firm admin or
 * super admin grants access (POST/PATCH /firms/:firmId/users). Admin-created
 * users go through the firm-scoped users API instead.
 */
export async function registerUser(input: { name: string; email: string; password: string }) {
  const user = await createUser({
    name: input.name,
    email: input.email,
    password: input.password,
    role: 'viewer',
    firmId: null,
    firmAccessIds: [],
    createdBy: 'self',
  });
  return toAuthUser(user as any);
}

export async function loginUser(email: string, password: string) {
  const user = await userRepository.findByEmail(email);
  const okPw = await verifyPassword(password, user?.passwordHash);
  if (!user || !okPw) throw AppError.invalidCredentials();
  if (user.status !== 'active') throw AppError.authentication('Account is inactive or suspended');

  user.lastLoginAt = new Date();
  // Hashes made with an older cost (e.g. 12) are upgraded transparently on a successful login.
  if (needsRehash(user.passwordHash)) user.passwordHash = await hashPassword(password);
  await user.save();

  const authUser = toAuthUser(user);
  const access = signAccessToken(String(user._id), user.role);
  const { token: refreshToken, expiresAt } = await createRefreshToken(String(user._id));
  return {
    user: authUser,
    accessibleFirms: await accessibleFirms(authUser),
    permissions: authUser.permissions,
    accessToken: access.token,
    accessExpiresAt: access.expiresAt,
    refreshToken,
    refreshExpiresAt: expiresAt,
  };
}

export async function refreshAuth(refreshToken: string) {
  const result = await rotateRefreshToken(refreshToken);
  const authUser = await getUserAuthContext(result.userId);
  return {
    user: authUser,
    accessibleFirms: await accessibleFirms(authUser),
    accessToken: result.accessToken,
    accessExpiresAt: result.accessExpiresAt,
    refreshToken: result.refreshToken,
    refreshExpiresAt: result.refreshExpiresAt,
  };
}

export async function logoutUser(refreshToken: string) {
  if (refreshToken) await revokeRefreshToken(refreshToken);
}

export async function forgotPassword(email: string): Promise<string | null> {
  const user = await userRepository.findByEmail(email);
  if (!user) return null; // do not reveal existence
  const token = crypto.randomBytes(32).toString('hex');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  user.resetPasswordToken = hash;
  user.resetPasswordExpires = new Date(Date.now() + 30 * 60 * 1000);
  await user.save();
  return token;
}

export async function resetPassword(token: string, newPassword: string) {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const passwordHash = await hashPassword(newPassword);
  // Single atomic claim: the token must match and be unexpired, and is cleared in
  // the same write, so it can be used exactly once even under concurrent requests.
  const user = await UserModel.findOneAndUpdate(
    { resetPasswordToken: tokenHash, resetPasswordExpires: { $gt: new Date() }, isDeleted: false },
    { $set: { passwordHash, passwordChangedAt: new Date(), resetPasswordToken: null, resetPasswordExpires: null } },
    { new: true },
  );
  if (!user) throw AppError.validation('Reset token is invalid or expired');
  await revokeAllUserTokens(String(user._id));
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await userRepository.findByIdWithSecret(userId);
  if (!user) throw AppError.notFound('User not found');
  const okPw = await verifyPassword(currentPassword, user.passwordHash);
  if (!okPw) throw AppError.invalidCredentials('Current password is incorrect');
  user.passwordHash = await hashPassword(newPassword);
  user.passwordChangedAt = new Date();
  await user.save();
  await revokeAllUserTokens(userId);
}
