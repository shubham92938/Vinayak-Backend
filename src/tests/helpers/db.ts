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

export function useTestDatabase(opts: { seed?: boolean } = {}) {
  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    await mongoose.connect(replSet.getUri(), { dbName: 'vinayak_erp_test' });
    // Build indexes up front so unique constraints are enforced in tests.
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
    setStorageAdapter(memoryStorage);
    if (opts.seed !== false) {
      const summary = await seedDatabase({ reset: true, password: 'demo123' });
      if (summary.violations.length) throw new Error('Seed violations: ' + summary.violations.join('; '));
    }
  });

  afterAll(async () => {
    await mongoose.disconnect();
    await replSet?.stop();
    replSet = null;
  });
}
