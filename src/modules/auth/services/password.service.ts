import bcrypt from 'bcryptjs';
import { env } from '../../../config/env.js';

/**
 * bcrypt cost factor. Default 10 (OWASP minimum); configurable with BCRYPT_ROUNDS.
 * Each +1 doubles the CPU time of every login. On a small instance (e.g. Render's free
 * 0.1 CPU) cost 12 took ~3 s per login, cost 10 about a quarter of that. Lowered in tests.
 */
export const SALT_ROUNDS = env.NODE_ENV === 'test' ? 4 : env.BCRYPT_ROUNDS;

/** Pre-computed hash used to equalise timing when a user does not exist. */
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', SALT_ROUNDS);

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string | null | undefined): Promise<boolean> {
  // Always run a bcrypt comparison so response time doesn't reveal whether the account exists.
  const ok = await bcrypt.compare(plain, hash || DUMMY_HASH);
  return Boolean(hash) && ok;
}

/** True when a stored hash uses a different cost than the current setting (re-hash on next login). */
export function needsRehash(hash: string | null | undefined): boolean {
  const match = hash ? /^\$2[abxy]?\$(\d{2})\$/.exec(hash) : null;
  return match ? Number(match[1]) !== SALT_ROUNDS : false;
}

export function isStrongPassword(plain: string): boolean {
  return typeof plain === 'string' && plain.length >= 6;
}
