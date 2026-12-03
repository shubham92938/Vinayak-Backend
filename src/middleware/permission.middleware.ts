import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/http/errors.js';
import {
  AuthUser,
  ModuleName,
  Action,
  Scope,
  hasPermission,
  dataScopeFor,
  isSuperAdmin,
  permissionString,
} from '../common/permissions/index.js';
import { asyncHandler } from './async-handler.js';

/**
 * Enforce a module/action/scope permission for the resolved firm.
 * Super-admin is always allowed. Throws FORBIDDEN otherwise.
 */
export function requireModulePermission(
  module: ModuleName | string,
  action: Action,
  scope: Scope = 'all',
) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    const firmId = req.firmId;
    if (!user) throw AppError.authentication();
    if (!firmId) throw AppError.firmAccessDenied('No active firm in request');

    if (!hasPermission(user as AuthUser, firmId, { module, action, scope })) {
      throw AppError.forbidden(`You lack '${action}' permission on module '${module}'`);
    }
    next();
  });
}

/**
 * Enforce a permission on a route that is NOT tied to a firm (e.g. POST /firms).
 * Super-admin is always allowed, whether or not it belongs to a firm; everyone
 * else needs the permission in their global (non firm-specific) permissions.
 */
export function requireGlobalPermission(module: ModuleName | string, action: Action) {
  return asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user as AuthUser | undefined;
    if (!user) throw AppError.authentication();
    if (isSuperAdmin(user)) return next();
    if ((user.permissions ?? []).includes(permissionString(module, action, 'all'))) return next();
    throw AppError.forbidden(`You lack '${action}' permission on module '${module}'`);
  });
}

/** Attach the effective data scope ('own' | 'all') to the request. */
export function attachDataScope(module: ModuleName | string, action: Action) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const user = req.user;
    const firmId = req.firmId;
    if (user && firmId) {
      const scope = dataScopeFor(user as AuthUser, firmId, module, action);
      (req as any).dataScope = scope;
    }
    next();
  };
}

/** Read the effective data scope previously attached to the request. */
export function getDataScope(req: Request): Scope | null {
  return (req as any).dataScope ?? null;
}

export function requireExport(module: ModuleName | string) {
  return requireModulePermission(module, 'export', 'all');
}
