import bcrypt from 'bcryptjs';

/** bcrypt cost factor: 12 by default, lowered in tests for speed. */
const SALT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 12;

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

export function isStrongPassword(plain: string): boolean {
  return typeof plain === 'string' && plain.length >= 6;
}
