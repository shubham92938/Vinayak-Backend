import { TtlCache } from '../../common/cache/ttl-cache.js';
import { env } from '../../config/env.js';

export interface CachedFirm {
  id: string;
  code: string;
  name: string;
}

/** Active-firm lookups made by resolveFirm on every firm-scoped request. Cleared on firm writes. */
export const firmCache = new TtlCache<string, CachedFirm>(env.AUTH_CACHE_TTL_MS * 2);
