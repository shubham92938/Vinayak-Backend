import mongoose from 'mongoose';
import { env } from './env.js';
import logger from './logger.js';

let isConnected = false;

/**
 * Connect to MongoDB with startup validation, retry handling and
 * sensible pooling. Fails fast on connection error in production.
 */
export async function connectDatabase(): Promise<typeof mongoose> {
  if (isConnected) return mongoose;

  const uri = env.MONGODB_URI;
  const dbName = env.MONGODB_DB_NAME;

  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    isConnected = true;
    logger.info({ dbName }, 'MongoDB connected');
  });
  mongoose.connection.on('error', (err) => {
    logger.error({ err }, 'MongoDB connection error');
  });
  mongoose.connection.on('disconnected', () => {
    isConnected = false;
    logger.warn('MongoDB disconnected');
  });

  const options: mongoose.ConnectOptions = {
    dbName,
    maxPoolSize: 20,
    minPoolSize: 2,
    socketTimeoutMS: 30000,
    serverSelectionTimeoutMS: 15000,
    heartbeatFrequencyMS: 10000,
  };

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await mongoose.connect(uri, options);
      return mongoose;
    } catch (err) {
      logger.error({ attempt, err }, `MongoDB connect attempt ${attempt} failed`);
      if (attempt === 5) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
  throw new Error('Unable to connect to MongoDB');
}

export async function disconnectDatabase(): Promise<void> {
  if (!isConnected) return;
  await mongoose.disconnect();
  isConnected = false;
  logger.info('MongoDB disconnected gracefully');
}

export async function healthCheck(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1) return false;
  await mongoose.connection.db?.admin().ping();
  return true;
}

/**
 * Run `fn` inside a MongoDB transaction. Uses the driver's
 * `session.withTransaction`, which retries the whole callback on
 * TransientTransactionError (e.g. write conflicts from concurrent stock
 * updates) and retries commits with UnknownTransactionCommitResult.
 * Business errors (AppError) abort immediately and are rethrown.
 * The callback must therefore be idempotent with respect to non-DB side effects.
 */
export async function withTransaction<T>(fn: (session: mongoose.ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(
      async () => {
        result = await fn(session);
      },
      { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' },
    );
    return result;
  } finally {
    await session.endSession();
  }
}

/**
 * Join an existing transaction when `session` is given (composite workflows,
 * e.g. sales-order → sale conversion), otherwise start a new one.
 */
export function runInTransaction<T>(
  session: mongoose.ClientSession | undefined,
  fn: (session: mongoose.ClientSession) => Promise<T>,
): Promise<T> {
  return session ? fn(session) : withTransaction(fn);
}
