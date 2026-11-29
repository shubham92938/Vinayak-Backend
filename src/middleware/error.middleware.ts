import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AppError, ErrorCode, isAppError } from '../common/http/errors.js';
import { fail } from '../common/http/response.js';
import { env } from '../config/env.js';
import logger from '../config/logger.js';

/** 404 handler for unmatched routes. */
export function notFoundHandler(req: Request, res: Response) {
  fail(res, ErrorCode.NOT_FOUND, `Route not found: ${req.method} ${req.path}`, 404);
}

/** Central error handler. Never leaks stack traces in production. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const requestId = req.requestId;

  if (res.headersSent) {
    return;
  }

  if (isAppError(err)) {
    if (err.status >= 500) {
      logger.error({ requestId, code: err.code, err }, 'Operational server error');
    }
    return fail(
      res,
      err.code,
      err.message,
      err.status,
      err.details as unknown[],
    );
  }

  if (err instanceof z.ZodError) {
    const details = err.issues.map((i) => ({
      field: i.path.join('.'),
      message: i.message,
      code: i.code,
    }));
    return fail(res, ErrorCode.VALIDATION_ERROR, 'The request is invalid', 400, details);
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return fail(res, ErrorCode.VALIDATION_ERROR, 'Validation failed', 400, details);
  }

  if (err instanceof mongoose.Error.CastError) {
    return fail(res, ErrorCode.VALIDATION_ERROR, `Invalid value for '${err.path}'`, 400);
  }

  if ((err as any)?.name === 'MulterError') {
    const me = err as any;
    const message =
      me.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file exceeds the maximum allowed size' : `Upload error: ${me.message}`;
    return fail(res, ErrorCode.FILE_INVALID, message, 400);
  }

  if ((err as any)?.code === 11000) {
    const key = Object.keys((err as any).keyValue ?? {})[0] ?? 'field';
    return fail(
      res,
      ErrorCode.DUPLICATE_RESOURCE,
      `A record with this ${key} already exists`,
      409,
      [{ field: key, message: 'duplicate' }],
    );
  }

  logger.error({ requestId, err }, 'Unhandled error');

  const message = env.NODE_ENV === 'production' ? 'Internal server error' : (err as Error)?.message ?? 'Internal server error';
  return fail(res, ErrorCode.INTERNAL_ERROR, message, 500);
}
