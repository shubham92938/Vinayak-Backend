import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { NotificationModel } from './notification.model.js';
import { AppError } from '../../common/http/errors.js';

const router = Router({ mergeParams: true });

// User-scoped: only the authenticated user's notifications in this firm.
router.get(
  '/',
  requireModulePermission('Notifications', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const filter: any = { firmId: req.firmId!, userId: req.user!.id, isDeleted: false };
    const total = await NotificationModel.countDocuments(filter);
    const items = await NotificationModel.find(filter).sort({ createdAt: -1 }).skip((query.page - 1) * query.pageSize).limit(query.pageSize);
    const unread = await NotificationModel.countDocuments({ ...filter, read: false });
    ok(
      res,
      {
        notifications: items.map((n) => ({
          id: String(n._id),
          type: n.type,
          title: n.title,
          message: n.message,
          read: n.read,
          readAt: n.readAt,
          referenceType: n.referenceType,
          referenceId: n.referenceId,
          createdAt: n.createdAt,
        })),
        unread,
      },
      200,
      { page: query.page, pageSize: query.pageSize, total, totalPages: Math.ceil(total / query.pageSize) || 1 },
    );
  }),
);

router.patch(
  '/:id/read',
  requireModulePermission('Notifications', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await NotificationModel.findOne({ _id: req.params.id, firmId: req.firmId!, userId: req.user!.id, isDeleted: false });
    if (!doc) throw AppError.notFound('Notification not found');
    doc.read = true;
    doc.readAt = new Date();
    await doc.save();
    ok(res, { id: String(doc._id), read: doc.read, readAt: doc.readAt });
  }),
);

router.post(
  '/read-all',
  requireModulePermission('Notifications', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    await NotificationModel.updateMany(
      { firmId: req.firmId!, userId: req.user!.id, isDeleted: false, read: false },
      { $set: { read: true, readAt: new Date() } },
    );
    ok(res, { success: true });
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Notifications', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await NotificationModel.findOne({ _id: req.params.id, firmId: req.firmId!, userId: req.user!.id, isDeleted: false });
    if (!doc) throw AppError.notFound('Notification not found');
    await NotificationModel.findOneAndUpdate({ _id: doc._id }, { $set: { isDeleted: true, deletedAt: new Date() } });
    noContent(res);
  }),
);

export const notificationsRouter: Router = router;
