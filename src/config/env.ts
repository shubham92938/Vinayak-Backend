/**
 * Centralised, validated environment configuration.
 * The process fails fast with a clear message when required
 * variables are missing or invalid.
 */
import 'dotenv/config';
import { z } from 'zod';

const nodeEnvSchema = z.enum(['development', 'test', 'production']);

const rawFrontend = (process.env.FRONTEND_URL ?? '').split(',').map((s) => s.trim()).filter(Boolean);

const schema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  API_PREFIX: z.string().default('/api/v1'),
  FRONTEND_URL: z.array(z.string().min(1)).default(['http://localhost:5173']),

  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().min(1).default('vinayak_erp'),

  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_REFRESH_SECRET: z.string().min(16, 'JWT_REFRESH_SECRET must be at least 16 characters'),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('30d'),

  COOKIE_DOMAIN: z.string().optional(),
  COOKIE_SECURE: z.enum(['true', 'false']).default('false'),

  // Where uploaded files live: auto = Firebase when configured, else local disk.
  STORAGE_DRIVER: z.enum(['auto', 'local', 'gridfs', 'firebase']).default('auto'),
  // HMAC key for signed file URLs (GridFS). Defaults to a key derived from JWT_ACCESS_SECRET.
  FILE_URL_SECRET: z.string().min(32, 'FILE_URL_SECRET must be at least 32 characters').optional(),

  FIREBASE_PROJECT_ID: z.string().optional(),
  FIREBASE_CLIENT_EMAIL: z.string().optional(),
  FIREBASE_PRIVATE_KEY: z.string().optional(),
  FIREBASE_STORAGE_BUCKET: z.string().optional(),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().int().positive().default(5),

  SEED_DEMO_PASSWORD: z.string().default('demo123'),
  PUBLIC_BASE_URL: z.string().optional(),
  TRUST_PROXY: z.enum(['true', 'false']).default('false'),
  ALLOW_SEED_IN_PRODUCTION: z.enum(['true', 'false']).default('false'),
  // bcrypt cost for new password hashes (10 is OWASP's minimum; each +1 doubles login CPU time).
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(10),
  // How long the signed-in user context is cached in memory (firms: twice this). 0 disables.
  AUTH_CACHE_TTL_MS: z.coerce.number().int().min(0).max(300_000).optional(),
});

// In test mode a dummy MongoDB URI is tolerated (tests supply their own).
const isTest = process.env.NODE_ENV === 'test';
if (isTest && !process.env.MONGODB_URI) {
  process.env.MONGODB_URI = 'mongodb://localhost:27017/vinayak_erp_test';
}

const parsed = schema.safeParse({
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  API_PREFIX: process.env.API_PREFIX,
  FRONTEND_URL: rawFrontend,
  MONGODB_URI: process.env.MONGODB_URI,
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME,
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET,
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET,
  JWT_ACCESS_EXPIRES_IN: process.env.JWT_ACCESS_EXPIRES_IN,
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN,
  COOKIE_DOMAIN: process.env.COOKIE_DOMAIN,
  COOKIE_SECURE: process.env.COOKIE_SECURE,
  STORAGE_DRIVER: process.env.STORAGE_DRIVER?.trim() || undefined,
  FILE_URL_SECRET: process.env.FILE_URL_SECRET?.trim() || undefined,
  FIREBASE_PROJECT_ID: process.env.FIREBASE_PROJECT_ID,
  FIREBASE_CLIENT_EMAIL: process.env.FIREBASE_CLIENT_EMAIL,
  FIREBASE_PRIVATE_KEY: process.env.FIREBASE_PRIVATE_KEY,
  FIREBASE_STORAGE_BUCKET: process.env.FIREBASE_STORAGE_BUCKET,
  LOG_LEVEL: process.env.LOG_LEVEL,
  MAX_UPLOAD_SIZE_MB: process.env.MAX_UPLOAD_SIZE_MB,
  SEED_DEMO_PASSWORD: process.env.SEED_DEMO_PASSWORD,
  PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL,
  TRUST_PROXY: process.env.TRUST_PROXY,
  ALLOW_SEED_IN_PRODUCTION: process.env.ALLOW_SEED_IN_PRODUCTION,
  BCRYPT_ROUNDS: process.env.BCRYPT_ROUNDS?.trim() || undefined,
  AUTH_CACHE_TTL_MS: process.env.AUTH_CACHE_TTL_MS?.trim() || undefined,
});

if (!parsed.success) {
  const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  // eslint-disable-next-line no-console
  console.error(`\n[env] Invalid or missing environment variables:\n${issues}\n`);
  throw new Error('Environment validation failed');
}

export type Env = z.infer<typeof schema>;

export const env = {
  ...parsed.data,
  // Off in tests so every test sees writes immediately; 30 s otherwise.
  AUTH_CACHE_TTL_MS: parsed.data.AUTH_CACHE_TTL_MS ?? (parsed.data.NODE_ENV === 'test' ? 0 : 30_000),
};

// ---- Production hardening: refuse to boot with unsafe settings ----
if (env.NODE_ENV === 'production') {
  const problems: string[] = [];
  if (env.JWT_ACCESS_SECRET.length < 32) problems.push('JWT_ACCESS_SECRET must be at least 32 characters in production');
  if (env.JWT_REFRESH_SECRET.length < 32) problems.push('JWT_REFRESH_SECRET must be at least 32 characters in production');
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) problems.push('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must differ');
  if (env.COOKIE_SECURE !== 'true') problems.push('COOKIE_SECURE must be "true" in production (HTTPS only refresh cookie)');
  if (problems.length) {
    // eslint-disable-next-line no-console
    console.error(`\n[env] Unsafe production configuration:\n${problems.map((p) => `  - ${p}`).join('\n')}\n`);
    throw new Error('Environment validation failed');
  }
}

export const firebaseConfigured = Boolean(
  env.FIREBASE_PROJECT_ID && env.FIREBASE_CLIENT_EMAIL && env.FIREBASE_PRIVATE_KEY && env.FIREBASE_STORAGE_BUCKET,
);

export const cookieSecure = env.COOKIE_SECURE === 'true';

export type StorageDriver = 'local' | 'gridfs' | 'firebase';

/** The storage backend actually in use (STORAGE_DRIVER=auto resolved). */
export const storageDriver: StorageDriver =
  env.STORAGE_DRIVER === 'auto' ? (firebaseConfigured ? 'firebase' : 'local') : env.STORAGE_DRIVER;

if (storageDriver === 'firebase' && !firebaseConfigured) {
  // eslint-disable-next-line no-console
  console.error('\n[env] STORAGE_DRIVER=firebase needs FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY and FIREBASE_STORAGE_BUCKET.\n');
  throw new Error('Environment validation failed');
}

if (env.NODE_ENV === 'production') {
  if (storageDriver === 'local') {
    // eslint-disable-next-line no-console
    console.warn('[env] Uploads are stored on local disk. Files are lost on hosts with ephemeral disks (Render, Railway...) and are not shared between instances. Use STORAGE_DRIVER=gridfs or configure Firebase.');
  }
  if (storageDriver === 'gridfs' && !env.PUBLIC_BASE_URL) {
    // eslint-disable-next-line no-console
    console.warn('[env] STORAGE_DRIVER=gridfs without PUBLIC_BASE_URL: file URLs are relative and only work when the frontend is served from the API origin.');
  }
}
