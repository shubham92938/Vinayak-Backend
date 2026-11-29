import type { Server } from 'http';
import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import logger from './config/logger.js';

let server: Server | null = null;
let shuttingDown = false;

async function shutdown(signal: string, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.warn({ signal }, 'Shutting down gracefully');
  // Hard stop if connections don't drain in time (e.g. long-polling clients).
  const force = setTimeout(() => process.exit(exitCode || 1), 10_000);
  force.unref();
  try {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    await disconnectDatabase();
  } catch (err) {
    logger.error({ err }, 'Error during shutdown');
  } finally {
    process.exit(exitCode);
  }
}

async function start() {
  try {
    await connectDatabase();
    server = app.listen(env.PORT, '0.0.0.0', () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Vinayak ERP API listening');
    });
    // Slightly above typical load-balancer idle timeouts to avoid 502s on keep-alive reuse.
    server.keepAliveTimeout = 65_000;
    server.headersTimeout = 66_000;
  } catch (err) {
    logger.error({ err }, 'Failed to start server');
    process.exit(1);
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => {
  logger.error({ err: reason }, 'Unhandled promise rejection');
});
process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  void shutdown('uncaughtException', 1);
});

void start();

export { start };
