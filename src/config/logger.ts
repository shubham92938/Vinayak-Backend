import pino from 'pino';
import { env } from './env.js';

// Pretty output only for local development (pino-pretty is a devDependency);
// production and tests emit structured JSON.
const isDev = env.NODE_ENV === 'development';

export const logger = pino({
  level: env.LOG_LEVEL,
  transport: isDev
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
  // Never serialise request/response bodies that could leak secrets.
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.tokenHash',
      '*.accessToken',
      '*.refreshToken',
      '*.privateKey',
      '*.FIREBASE_PRIVATE_KEY',
      '*.secret',
    ],
    remove: true,
  },
});

export default logger;
