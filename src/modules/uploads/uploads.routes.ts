import { loadManagedUser } from '../users/user.routes.js';
import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { makeUploader } from '../../middleware/upload.middleware.js';
import { ok } from '../../common/http/response.js';
import { AppError } from '../../common/http/errors.js';
import { processAndUploadImage, deleteStoredFile, resolveImageUrl } from './upload.service.js';
import { FirmModel } from '../firms/firm.model.js';
import { UserModel } from '../users/user.model.js';

const router = Router({ mergeParams: true });

// Firm logo
router.post(
  '/logo',
  requireModulePermission('Firms', 'edit'),
  makeUploader({ field: 'file' }),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw AppError.fileInvalid('No image file provided');
    const firm = await FirmModel.findOne({ _id: req.firmId!, isDeleted: false });
    if (!firm) throw AppError.notFound('Firm not found');
    const meta = await processAndUploadImage(req.file, {
      firmId: req.firmId!,
      entityType: 'logo',
      entityId: req.firmId!,
      previousStoragePath: firm.logo?.storagePath,
      uploadedBy: req.user!.id,
    });
    firm.logo = meta as any;
    await firm.save();
    const data = { ...meta, url: await resolveImageUrl(meta) };
    ok(res, data);
  }),
);

// User avatar
router.post(
  '/users/:userId/avatar',
  requireModulePermission('Users & Permissions', 'edit'),
  makeUploader({ field: 'file' }),
  asyncHandler(async (req: Request, res: Response) => {
    if (!req.file) throw AppError.fileInvalid('No image file provided');
    // Same guard as the users API: target must belong to this firm.
    const user = await loadManagedUser(req, { allowSelf: true });
    const meta = await processAndUploadImage(req.file, {
      firmId: req.firmId!,
      entityType: 'users',
      entityId: req.params.userId,
      previousStoragePath: (user.avatar as any)?.storagePath,
      uploadedBy: req.user!.id,
    });
    user.avatar = meta as any;
    await user.save();
    const data = { ...meta, url: await resolveImageUrl(meta) };
    ok(res, data);
  }),
);

// Delete firm logo
router.delete(
  '/logo',
  requireModulePermission('Firms', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const firm = await FirmModel.findOne({ _id: req.firmId!, isDeleted: false });
    if (!firm) throw AppError.notFound('Firm not found');
    await deleteStoredFile((firm.logo as any)?.storagePath);
    firm.logo = undefined as any;
    await firm.save();
    ok(res, { success: true });
  }),
);

export const uploadsRouter: Router = router;
