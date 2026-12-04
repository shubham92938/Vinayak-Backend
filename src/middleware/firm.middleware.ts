import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/http/errors.js';
import { hasFirmAccess, AuthUser } from '../common/permissions/index.js';
import { FirmModel } from '../modules/firms/firm.model.js';
import { firmCache } from '../modules/firms/firm-cache.js';
import { asyncHandler } from './async-handler.js';

/**
 * Resolve the active firm from the :firmId route param and verify access.
 * Access is checked *before* any lookup, so users get the same
 * FIRM_ACCESS_DENIED (403) for an inaccessible firm and a non-existent one —
 * the API never reveals which firm IDs exist. Only users with access to all
 * firms (super admin) can observe a 404 for a missing firm.
 */
export const resolveFirm = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = req.user;
  if (!user) throw AppError.authentication();

  const firmId = req.params.firmId;
  if (!firmId) throw AppError.validation('firmId is required');

  if (!hasFirmAccess(user as AuthUser, firmId)) throw AppError.firmAccessDenied();

  let cached = firmCache.get(firmId);
  if (!cached) {
    const firm = await FirmModel.findOne({ _id: firmId, isDeleted: false }, { code: 1, name: 1 }).lean();
    if (!firm) throw AppError.notFound('Firm not found');
    cached = { id: String(firm._id), code: firm.code, name: firm.name };
    firmCache.set(firmId, cached);
  }

  req.firmId = firmId;
  req.firm = { ...cached };
  next();
});

/** Convenience guard enforcing firm access before a handler runs. */
export function requireFirmAccess(req: Request): void {
  const user = req.user;
  const firmId = req.firmId;
  if (!user || !firmId) throw AppError.firmAccessDenied();
  if (!hasFirmAccess(user as AuthUser, firmId)) throw AppError.firmAccessDenied();
}
