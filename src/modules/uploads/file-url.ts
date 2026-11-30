/**
 * Signed, expiring file tokens for storage backends served by this API
 * (GridFS). A token binds one storage path to an expiry time with an
 * HMAC-SHA256 signature, so a URL works without an Authorization header
 * (e.g. in an <img> tag) but cannot be forged, altered or used forever.
 *
 * Token format: base64url(storagePath) "." expiryUnixSeconds "." base64url(hmac)
 */
import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const HOUR_MS = 60 * 60 * 1000;
const TOKEN_RE = /^([A-Za-z0-9_-]{4,1024})\.(\d{9,12})\.([A-Za-z0-9_-]{43})$/;

let cachedKey: Buffer | null = null;

/** Signing key: FILE_URL_SECRET, or a key derived from JWT_ACCESS_SECRET (domain-separated). */
function signingKey(): Buffer {
  if (cachedKey) return cachedKey;
  cachedKey = env.FILE_URL_SECRET
    ? Buffer.from(env.FILE_URL_SECRET, 'utf8')
    : crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update('vinayak-erp:file-url-signing:v1').digest();
  return cachedKey;
}

function sign(storagePath: string, exp: number): string {
  return crypto.createHmac('sha256', signingKey()).update(`${storagePath}\n${exp}`).digest('base64url');
}

/** Reject anything that is not a plain relative storage key. */
export function isSafeStoragePath(p: string): boolean {
  return (
    p.length > 0 &&
    p.length <= 512 &&
    !p.startsWith('/') &&
    !p.includes('\\') &&
    !p.includes('\0') &&
    !p.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')
  );
}

/**
 * Expiry is rounded up to a whole window, so the same file gets the same URL
 * for the whole window (browser-cache friendly). Lifetime is between
 * `ttlMs` and 2 × `ttlMs`.
 */
export function fileTokenExpiry(ttlMs = HOUR_MS, now = Date.now()): number {
  const windowMs = Math.max(60_000, ttlMs);
  return Math.floor(((Math.floor(now / windowMs) + 2) * windowMs) / 1000);
}

export function createFileToken(storagePath: string, ttlMs = HOUR_MS, now = Date.now()): string {
  if (!isSafeStoragePath(storagePath)) throw new Error('Invalid storage path');
  const exp = fileTokenExpiry(ttlMs, now);
  return `${Buffer.from(storagePath, 'utf8').toString('base64url')}.${exp}.${sign(storagePath, exp)}`;
}

export type FileTokenResult =
  | { ok: true; storagePath: string; expiresAt: number }
  | { ok: false; reason: 'malformed' | 'invalid' | 'expired' };

export function verifyFileToken(token: string, now = Date.now()): FileTokenResult {
  const m = TOKEN_RE.exec(token);
  if (!m) return { ok: false, reason: 'malformed' };
  const storagePath = Buffer.from(m[1], 'base64url').toString('utf8');
  // Round-trip check rejects non-canonical encodings of the same path.
  if (Buffer.from(storagePath, 'utf8').toString('base64url') !== m[1] || !isSafeStoragePath(storagePath)) {
    return { ok: false, reason: 'malformed' };
  }
  const exp = Number(m[2]);
  const expected = Buffer.from(sign(storagePath, exp));
  const given = Buffer.from(m[3]);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
    return { ok: false, reason: 'invalid' };
  }
  if (exp * 1000 <= now) return { ok: false, reason: 'expired' };
  return { ok: true, storagePath, expiresAt: exp * 1000 };
}

/** Public URL of the file-serving route for a storage path. */
export function buildFileUrl(storagePath: string, ttlMs = HOUR_MS): string {
  const base = (env.PUBLIC_BASE_URL ?? '').replace(/\/+$/, '');
  return `${base}${env.API_PREFIX}/files/${createFileToken(storagePath, ttlMs)}`;
}
