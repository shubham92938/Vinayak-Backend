import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import YAML from 'yaml';
import { env } from './config/env.js';
import logger from './config/logger.js';
import { healthCheck } from './config/database.js';
import { requestIdMiddleware } from './middleware/request-id.middleware.js';
import { sanitizeInput } from './middleware/sanitize.middleware.js';
import { notFoundHandler, errorHandler } from './middleware/error.middleware.js';
import { apiRouter } from './routes/index.js';
import { isLocalStorage } from './modules/uploads/storage-adapter.js';
import { clientIp } from './common/http/client-ip.js';

const isTest = env.NODE_ENV === 'test';
const rateLimitBody = (message: string) => ({ success: false, error: { code: 'RATE_LIMITED', message } });
/** Rate-limit per real visitor, not per proxy address (see clientIp). */
const byClientIp = (req: Request) => clientIp(req);

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  // Query strings are parsed flat (no nested objects) — blocks ?a[$ne]=x style injection.
  app.set('query parser', 'simple');
  if (env.TRUST_PROXY === 'true') app.set('trust proxy', 1);

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

  // Exact CORS allowlist from FRONTEND_URL (comma-separated), with credentials for the refresh cookie.
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || env.FRONTEND_URL.includes(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
      exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    }),
  );

  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false, limit: '1mb' }));
  app.use(sanitizeInput);

  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as any).requestId,
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      // Health checks (Render every few seconds + the keep-alive ping) would drown the logs.
      autoLogging: isTest ? false : { ignore: (req) => req.url === '/health' || req.url === '/favicon.ico' },
    }),
  );

  // ---- Health ----
  const health = (_req: Request, res: Response) => res.json({ success: true, data: { status: 'ok', uptime: process.uptime() } });
  const ready = async (_req: Request, res: Response) => {
    const okDb = await healthCheck().catch(() => false);
    if (okDb) return res.json({ success: true, data: { status: 'ready', database: 'connected' } });
    return res.status(503).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Database not ready' } });
  };
  // A friendly answer for people who open the API address in a browser.
  app.get('/', (_req: Request, res: Response) =>
    res.json({
      success: true,
      data: {
        name: 'Vinayak ERP API',
        status: 'ok',
        message: 'The API is running. Open the frontend app to use Vinayak ERP.',
        health: '/health',
        api: env.API_PREFIX,
        docs: `${env.API_PREFIX}/docs`,
      },
    }),
  );
  app.get('/favicon.ico', (_req: Request, res: Response) => res.status(204).end());
  app.get('/health', health);
  app.get('/ready', ready);
  app.get(`${env.API_PREFIX}/health`, health);
  app.get(`${env.API_PREFIX}/ready`, ready);

  // ---- API docs ----
  const specPath = path.resolve(process.cwd(), 'docs/openapi.yaml');
  if (fs.existsSync(specPath)) {
    const spec = YAML.parse(fs.readFileSync(specPath, 'utf8'));
    app.get(`${env.API_PREFIX}/openapi.json`, (_req, res) => res.json(spec));
    app.use(`${env.API_PREFIX}/docs`, swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'Vinayak ERP API' }));
  }

  // ---- Rate limiting ----
  if (!isTest) {
    // File downloads (product grids load many images) get their own, higher budget.
    const isFileRequest = (req: Request) => req.path.startsWith('/files/');
    app.use(env.API_PREFIX, rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false, keyGenerator: byClientIp, skip: isFileRequest, message: rateLimitBody('Too many requests, please slow down') }));
    app.use(`${env.API_PREFIX}/files`, rateLimit({ windowMs: 60_000, limit: 3000, standardHeaders: true, legacyHeaders: false, keyGenerator: byClientIp, message: rateLimitBody('Too many file requests, please slow down') }));
    const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: true, legacyHeaders: false, keyGenerator: byClientIp, message: rateLimitBody('Too many attempts, please try again later') });
    app.use(`${env.API_PREFIX}/auth/login`, authLimiter);
    // Per-account limiter (body is already parsed): slows distributed brute force on one email.
    const loginAccountLimiter = rateLimit({
      windowMs: 15 * 60_000,
      limit: 10,
      standardHeaders: true,
      legacyHeaders: false,
      skipSuccessfulRequests: true,
      keyGenerator: (req) => `login:${String(req.body?.email ?? '').trim().toLowerCase()}`,
      message: rateLimitBody('Too many failed attempts for this account, please try again later'),
    });
    app.post(`${env.API_PREFIX}/auth/login`, loginAccountLimiter);
    app.use(`${env.API_PREFIX}/auth/register`, authLimiter);
    app.use(`${env.API_PREFIX}/auth/forgot-password`, authLimiter);
    app.use(`${env.API_PREFIX}/auth/reset-password`, authLimiter);
    const uploadLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 60, standardHeaders: true, legacyHeaders: false, keyGenerator: byClientIp, message: rateLimitBody('Too many uploads, please try again later') });
    app.use(/.*\/(image|logo|avatar)$/, (req, res, next) => (req.method === 'POST' ? uploadLimiter(req, res, next) : next()));
  }

  // ---- Local upload fallback (development without Firebase) ----
  if (isLocalStorage()) {
    app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads'), { fallthrough: false, index: false, dotfiles: 'deny' }));
  }

  app.use(env.API_PREFIX, apiRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
