import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { purchaseOrderRepository, PO_SER_OPT } from './purchase-order.repository.js';
import {
  createPurchaseOrder,
  confirmPurchaseOrder,
  receivePurchaseOrder,
  cancelPurchaseOrder,
} from './purchase-order.service.js';

function shape(data: any) {
  if (data?.items) data.items.forEach((i: any) => (i.qty = i.quantity));
  return data;
}

const createSchema = z.object({
  vendorId: z.string().min(1),
  items: z.array(z.object({ productId: z.string(), quantity: z.number().positive(), price: z.number().min(0).optional(), taxPct: z.number().min(0).max(100).optional(), discount: z.number().min(0).optional() })).min(1),
  discount: z.number().min(0).optional().default(0),
  expectedDelivery: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
});

const receiveSchema = z.object({
  items: z.array(z.object({ productId: z.string(), quantity: z.number().positive() })).min(1),
  notes: z.string().max(500).optional(),
});

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Purchase Orders', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.vendorId) extra.vendorId = req.query.vendorId;
    if (req.query.status) extra.status = req.query.status;
    const { items, total } = await purchaseOrderRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      searchFields: ['number', 'notes'],
      sortAllowlist: { number: 1, total: 1, status: 1, createdAt: 1 },
    });
    ok(res, serialize(items, PO_SER_OPT).map(shape), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.get(
  '/:id',
  requireModulePermission('Purchase Orders', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase order not found');
    ok(res, shape(serialize(doc, PO_SER_OPT)));
  }),
);

router.post(
  '/',
  requireModulePermission('Purchase Orders', 'create'),
  validateRequest({ body: createSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await createPurchaseOrder(req.firmId!, req.user!, req.body);
    ok(res, shape(data), 201);
  }),
);

router.patch(
  '/:id',
  requireModulePermission('Purchase Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase order not found');
    const updated = await purchaseOrderRepository.update(req.firmId!, req.params.id, { notes: req.body.notes ?? doc.notes, updatedBy: req.user!.id });
    ok(res, shape(serialize(updated, PO_SER_OPT)));
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Purchase Orders', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase order not found');
    if (!['Draft', 'Cancelled'].includes(doc.status)) {
      throw AppError.invalidStatusTransition('Delete is only allowed for draft or cancelled orders');
    }
    await purchaseOrderRepository.softDelete(req.firmId!, req.params.id);
    noContent(res);
  }),
);

router.post(
  '/:id/confirm',
  requireModulePermission('Purchase Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await confirmPurchaseOrder(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/receive',
  requireModulePermission('Purchase Orders', 'edit'),
  validateRequest({ body: receiveSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await receivePurchaseOrder(req.firmId!, req.params.id, req.user!, req.body)));
  }),
);

router.post(
  '/:id/cancel',
  requireModulePermission('Purchase Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await cancelPurchaseOrder(req.firmId!, req.params.id)));
  }),
);

export const purchaseOrdersRouter: Router = router;
