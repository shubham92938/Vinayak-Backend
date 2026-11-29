import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/http/errors.js';
import { hasFirmAccess, AuthUser } from '../common/permissions/index.js';
import { FirmModel } from '../modules/firms/firm.model.js';
import { asyncHandler } from './async-handler.js';

/**
 * Resolve the active firm from the :firmId route param and verify the
 * authenticated user has access to it. We deliberately return 404 (and
 * not 403) for both a missing firm and a firm the user cannot access, so
 * the API never reveals whether an inaccessible record exists.
 */
export const resolveFirm = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const user = req.user;
  if (!user) throw AppError.authentication();

  const firmId = req.params.firmId;
  if (!firmId) throw AppError.validation('firmId is required');

  // Super-admin may resolve any firm; others must have explicit access.
  const firm = await FirmModel.findOne({ _id: firmId, isDeleted: false });
  if (!firm) {
    // Indistinguishable from forbidden access.
    throw AppError.notFound('Firm not found');
  }

  if (!hasFirmAccess(user as AuthUser, firmId)) {
    throw AppError.notFound('Firm not found');
  }

  req.firmId = firmId;
  req.firm = { id: String(firm._id), code: firm.code, name: firm.name };
  next();
});

/** Convenience guard enforcing firm access before a handler runs. */
export function requireFirmAccess(req: Request): void {
  const user = req.user;
  const firmId = req.firmId;
  if (!user || !firmId) throw AppError.firmAccessDenied();
  if (!hasFirmAccess(user as AuthUser, firmId)) throw AppError.firmAccessDenied();
}
