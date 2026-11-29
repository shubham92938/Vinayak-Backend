import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import logger from './config/logger.js';

async function start() {
  try {
    await connectDatabase();
    const server = app.listen(env.PORT, () => {
      logger.info({ port: env.PORT, env: env.NODE_ENV }, 'Vinayak ERP API listening');
    });

    const shutdown = async (signal: string) => {
      logger.warn(`Received ${signal}, shutting down gracefully`);
      server.close();
      await disconnectDatabase().catch(() => undefined);
      process.exit(0);
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  } catch (err) {
    logger.error({ err }, 'Failed to start server');
    process.exit(1);
  }
}

start();

export { start };
