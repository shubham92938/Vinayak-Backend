import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { env } from '../../../config/env.js';
import { AppError } from '../../../common/http/errors.js';
import { RefreshTokenModel } from '../refresh-token.model.js';
import { UserModel } from '../../users/user.model.js';

const REFRESH_COOKIE_NAME = 'vinayak_refresh';

export interface AccessTokenPayload {
  sub: string;
  role: string;
  type: 'access';
  iat?: number;
}

/** Parse a JWT-style expiry string ('15m', '30d', '3600s') into milliseconds. */
export function parseExpiry(value: string): number {
  const match = /^(\d+)\s*(ms|s|m|h|d)?$/.exec(value.trim());
  if (!match) return 15 * 60 * 1000;
  const n = parseInt(match[1], 10);
  switch (match[2]) {
    case 'ms':
      return n;
    case 's':
      return n * 1000;
    case 'm':
      return n * 60 * 1000;
    case 'h':
      return n * 60 * 60 * 1000;
    case 'd':
      return n * 24 * 60 * 60 * 1000;
    default:
      return n * 1000;
  }
}

export function signAccessToken(userId: string, role: string): { token: string; expiresAt: number } {
  const token = jwt.sign({ sub: userId, role, type: 'access' }, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN,
  } as jwt.SignOptions);
  const expiresAt = Date.now() + parseExpiry(env.JWT_ACCESS_EXPIRES_IN);
  return { token, expiresAt };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AccessTokenPayload;
    if (decoded.type !== 'access') throw new Error('wrong token type');
    return decoded;
  } catch {
    throw AppError.authentication('Invalid or expired access token');
  }
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Generate an opaque refresh token, hash it, and persist it. */
export async function createRefreshToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(48).toString('hex');
  const hash = sha256(token);
  const expiresAt = new Date(Date.now() + parseExpiry(env.JWT_REFRESH_EXPIRES_IN));
  await RefreshTokenModel.create({ userId, tokenHash: hash, expiresAt });
  return { token, expiresAt };
}

export interface RefreshResult {
  accessToken: string;
  accessExpiresAt: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  userId: string;
}

/**
 * Rotate a refresh token: atomically revoke the presented token and issue a
 * new pair. Presenting an already-revoked token is treated as token theft
 * and revokes every session of that user (refresh-token reuse detection).
 */
export async function rotateRefreshToken(oldToken: string): Promise<RefreshResult> {
  const oldHash = sha256(oldToken);
  const now = new Date();
  const record = await RefreshTokenModel.findOneAndUpdate(
    { tokenHash: oldHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now } },
    { new: true },
  );
  if (!record) {
    const reused = await RefreshTokenModel.findOne({ tokenHash: oldHash });
    if (reused?.revokedAt) await revokeAllUserTokens(reused.userId);
    throw AppError.authentication('Refresh token is invalid or expired');
  }
  const user = await UserModel.findOne({ _id: record.userId, isDeleted: false });
  if (!user || user.status !== 'active') {
    throw AppError.authentication('Account is no longer active');
  }
  const newRefresh = await createRefreshToken(record.userId);
  record.replacedBy = sha256(newRefresh.token);
  await record.save();
  const access = signAccessToken(String(user._id), user.role);
  return {
    accessToken: access.token,
    accessExpiresAt: access.expiresAt,
    refreshToken: newRefresh.token,
    refreshExpiresAt: newRefresh.expiresAt,
    userId: String(user._id),
  };
}

export async function revokeRefreshToken(token: string): Promise<void> {
  const hash = sha256(token);
  await RefreshTokenModel.updateOne({ tokenHash: hash, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function revokeAllUserTokens(userId: string): Promise<void> {
  await RefreshTokenModel.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

/**
 * Refresh cookie: HttpOnly, scoped to the auth routes. SameSite=None is only
 * valid with Secure (cross-site HTTPS deployments); otherwise use Lax.
 */
export function refreshCookieOptions() {
  const secure = env.COOKIE_SECURE === 'true';
  return {
    httpOnly: true,
    secure,
    sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
    domain: env.COOKIE_DOMAIN || undefined,
    path: `${env.API_PREFIX}/auth`,
    maxAge: parseExpiry(env.JWT_REFRESH_EXPIRES_IN),
  };
}

export const REFRESH_COOKIE = REFRESH_COOKIE_NAME;
