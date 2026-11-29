import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/http/errors.js';
import { verifyAccessToken } from '../modules/auth/services/jwt.service.js';
import { getUserAuthContext } from '../modules/users/user.service.js';

/**
 * Authenticate a request using the Bearer access token, then load the
 * user's security context. Enforces account status on every request.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.authentication('Missing or malformed Authorization header');
    }
    const token = header.slice(7).trim();
    const payload = verifyAccessToken(token);
    const user = await getUserAuthContext(payload.sub, payload.iat);
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

/** Lightweight variant used when auth is optional (e.g. public health). */
export function optionalAuthenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const payload = verifyAccessToken(header.slice(7).trim());
      getUserAuthContext(payload.sub)
        .then((user) => {
          req.user = user;
          next();
        })
        .catch(() => next());
    } catch {
      next();
    }
  } else {
    next();
  }
}
