import { TtlCache } from '../../common/cache/ttl-cache.js';
import { env } from '../../config/env.js';
import type { AuthUser } from '../../common/permissions/index.js';

export interface CachedAuthContext {
  user: AuthUser;
  status: string;
  passwordChangedAt: number | null;
}

/**
 * Signed-in user contexts, keyed by user id. Every authenticated request needs one; caching it
 * saves a database round trip per request. Cleared on any write to the users collection
 * (hooks in user.model.ts); status and password-change checks still run on the cached copy.
 */
export const userAuthCache = new TtlCache<string, CachedAuthContext>(env.AUTH_CACHE_TTL_MS);
