/**
 * Integration-test database: an in-memory single-node replica set
 * (transactions require a replica set). Each test file gets a fresh
 * database seeded with the deterministic demo data.
 */
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { beforeAll, afterAll } from 'vitest';
import { seedDatabase } from '../../seed/run-seed.js';
import { setStorageAdapter } from '../../modules/uploads/storage-adapter.js';
import { memoryStorage } from './storage.js';

let replSet: MongoMemoryReplSet | null = null;

/**
 * Database source, in order of preference:
 *  1. TEST_MONGODB_URI — an existing replica set (each test file gets its own DB)
 *  2. mongodb-memory-server — downloads mongod on first run, or uses
 *     MONGOMS_SYSTEM_BINARY=/path/to/mongod when downloads are blocked
 */
export function useTestDatabase(opts: { seed?: boolean } = {}) {
  beforeAll(async () => {
    const dbName = `vinayak_test_${process.pid}_${Date.now()}`;
    if (process.env.TEST_MONGODB_URI) {
      await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName });
    } else {
      replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
      await mongoose.connect(replSet.getUri(), { dbName });
    }
    // Build indexes up front so unique constraints are enforced in tests.
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    setStorageAdapter(memoryStorage);
    if (opts.seed !== false) {
      const summary = await seedDatabase({ reset: true, password: 'demo123' });
      if (summary.violations.length) throw new Error('Seed violations: ' + summary.violations.join('; '));
    }
  });

  afterAll(async () => {
    if (process.env.TEST_MONGODB_URI) await mongoose.connection.dropDatabase().catch(() => undefined);
    await mongoose.disconnect();
    await replSet?.stop();
    replSet = null;
  });
}

/**
 * DB-backed suites. Set SKIP_DB_TESTS=1 only on machines that cannot run
 * mongod (they are never skipped implicitly, so CI fails loudly instead).
 */
import { describe } from 'vitest';
export const describeDb = process.env.SKIP_DB_TESTS === '1' ? describe.skip : describe;
