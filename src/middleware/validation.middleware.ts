import { Request, Response, NextFunction } from 'express';
import { z, ZodTypeAny } from 'zod';
import { AppError } from '../common/http/errors.js';

export interface ValidateSchemas {
  params?: ZodTypeAny;
  query?: ZodTypeAny;
  body?: ZodTypeAny;
}

/**
 * Validate request params/query/body against Zod schemas.
 * Parsed (and coerced) values replace the originals so downstream
 * handlers always receive validated data.
 */
export function validateRequest(schemas: ValidateSchemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params) as any;
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query) as any;
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body) as any;
      }
      next();
    } catch (err) {
      if (err instanceof z.ZodError) {
        const details = err.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
          code: i.code,
        }));
        next(AppError.validation('The request is invalid', details));
      } else {
        next(err);
      }
    }
  };
}
