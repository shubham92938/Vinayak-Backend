import type { Request } from 'express';
import type { ClientSession } from 'mongoose';
import type { AuthUser } from '../permissions/index.js';

/**
 * Express Request augmentation. Controllers and middleware can rely on
 * `req.user`, `req.firmId`, `req.firm` and an optional Mongoose `req.session`
 * (used by transactional write operations).
 */
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      requestId?: string;
      user?: AuthUser;
      firmId?: string;
      firm?: { id: string; code: string; name: string };
      session?: ClientSession;
      idempotencyKey?: string;
    }
  }
}

export {}; // ensure this is treated as a module
