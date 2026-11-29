import { Request, Response, NextFunction } from 'express';
import { uuid } from '../common/utils/id.js';

/** Assign a unique request id used in logs and API responses. */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const header = req.headers['x-request-id'];
  // Accept a client id only if it is short and safe for logs/headers.
  const id = typeof header === 'string' && /^[\w.:-]{1,64}$/.test(header) ? header : uuid();
  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
