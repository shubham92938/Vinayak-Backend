import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireGlobalPermission, requireModulePermission } from '../../middleware/permission.middleware.js';
import { resolveFirm } from '../../middleware/firm.middleware.js';
import { authenticate } from '../../middleware/auth.middleware.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { accessibleFirmIds } from '../users/user.service.js';
import { firmRepository } from './firm.repository.js';
import { FirmModel } from './firm.model.js';
import { firmCreateSchema, firmUpdateSchema } from './firm.schema.js';
import { resolveImageUrl } from '../uploads/upload.service.js';

// Each route authenticates itself. A router-level `use(authenticate)` would also
// run for every firm-scoped request that falls through to /firms/:firmId/*.
const router = Router();

async function shapeFirm(firm: any) {
  const data = serialize(firm, { nestedDocuments: ['logo'] });
  if (data.logo) data.logo.url = await resolveImageUrl(data.logo);
  return data;
}

// List firms accessible to the user.
router.get(
  '/',
  authenticate,
  asyncHandler(async (req: Request, res: Response) => {
    const access = accessibleFirmIds(req.user!);
    const filter: any = { isDeleted: false };
    if (access[0] !== '*') filter._id = { $in: access };
    const firms = await FirmModel.find(filter).sort({ name: 1 });
    const data = await Promise.all(firms.map(shapeFirm));
    ok(res, data);
  }),
);

router.post(
  '/',
  authenticate,
  requireGlobalPermission('Firms', 'create'),
  validateRequest({ body: firmCreateSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (await firmRepository.codeExists(req.body.code)) {
      throw AppError.duplicate('A firm with this code already exists');
    }
    const firm = await firmRepository.createFirm({
      ...req.body,
      code: req.body.code.toUpperCase(),
      createdBy: req.user!.id,
      updatedBy: req.user!.id,
    });
    ok(res, await shapeFirm(firm), 201);
  }),
);

router.get(
  '/:firmId',
  authenticate,
  resolveFirm,
  asyncHandler(async (req: Request, res: Response) => {
    const firm = await FirmModel.findOne({ _id: req.firmId!, isDeleted: false });
    if (!firm) throw AppError.notFound('Firm not found');
    ok(res, await shapeFirm(firm));
  }),
);

router.patch(
  '/:firmId',
  authenticate,
  resolveFirm,
  requireModulePermission('Firms', 'edit'),
  validateRequest({ body: firmUpdateSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (req.body.code && (await firmRepository.codeExists(req.body.code, req.firmId!))) {
      throw AppError.duplicate('A firm with this code already exists');
    }
    const updated = await firmRepository.update(req.firmId!, req.firmId!, { ...req.body, updatedBy: req.user!.id });
    if (!updated) throw AppError.notFound('Firm not found');
    ok(res, await shapeFirm(updated));
  }),
);

router.delete(
  '/:firmId',
  authenticate,
  resolveFirm,
  requireModulePermission('Firms', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    if (!(await firmRepository.softDelete(req.firmId!, req.firmId!))) throw AppError.notFound('Firm not found');
    noContent(res);
  }),
);

export const firmsRouter: Router = router;
