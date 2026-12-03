import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { salesOrderRepository, SALES_ORDER_SER_OPT } from './sales-order.repository.js';
import {
  createSalesOrder,
  confirmSalesOrder,
  fulfillSalesOrder,
  cancelSalesOrder,
  convertSalesOrderToSale,
} from './sales-order.service.js';

function shape(data: any) {
  if (data?.items) data.items.forEach((i: any) => (i.qty = i.quantity));
  return data;
}

const createSchema = z.object({
  customerId: z.string().min(1),
  items: z.array(z.object({ productId: z.string(), quantity: z.number().positive(), price: z.number().min(0).optional(), taxPct: z.number().min(0).max(100).optional(), discount: z.number().min(0).optional() })).min(1),
  discount: z.number().min(0).optional().default(0),
  advance: z.number().min(0).optional().default(0),
  paymentMode: z.string().optional().default('Cash'),
  expectedDelivery: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
  // Farmer subsidy, same semantics as sales: explicit amount wins over the rate.
  farmerType: z.enum(['Small Farmer', 'Big Farmer']).optional(),
  subsidyRate: z.number().min(0).max(100).optional(),
  subsidyAmount: z.number().min(0).optional(),
});

const fulfillSchema = z.object({
  items: z.array(z.object({ productId: z.string(), quantity: z.number().positive() })).min(1),
  notes: z.string().max(500).optional(),
});

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Sales Orders', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.customerId) extra.customerId = req.query.customerId;
    if (req.query.status) extra.status = req.query.status;
    const { items, total } = await salesOrderRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      searchFields: ['number', 'notes'],
      sortAllowlist: { number: 1, total: 1, status: 1, createdAt: 1 },
    });
    ok(res, serialize(items, SALES_ORDER_SER_OPT).map(shape), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.get(
  '/:id',
  requireModulePermission('Sales Orders', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await salesOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sales order not found');
    ok(res, shape(serialize(doc, SALES_ORDER_SER_OPT)));
  }),
);

router.post(
  '/',
  requireModulePermission('Sales Orders', 'create'),
  validateRequest({ body: createSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await createSalesOrder(req.firmId!, req.user!, req.body);
    ok(res, shape(data), 201);
  }),
);

router.patch(
  '/:id',
  requireModulePermission('Sales Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await salesOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sales order not found');
    const updated = await salesOrderRepository.update(req.firmId!, req.params.id, { notes: req.body.notes ?? doc.notes, updatedBy: req.user!.id });
    ok(res, shape(serialize(updated, SALES_ORDER_SER_OPT)));
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Sales Orders', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await salesOrderRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sales order not found');
    if (!['Draft', 'Cancelled'].includes(doc.status)) {
      throw AppError.invalidStatusTransition('Delete is only allowed for draft or cancelled orders');
    }
    await salesOrderRepository.softDelete(req.firmId!, req.params.id);
    noContent(res);
  }),
);

router.post(
  '/:id/confirm',
  requireModulePermission('Sales Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await confirmSalesOrder(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/fulfill',
  requireModulePermission('Sales Orders', 'edit'),
  validateRequest({ body: fulfillSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await fulfillSalesOrder(req.firmId!, req.params.id, req.user!, req.body)));
  }),
);

router.post(
  '/:id/cancel',
  requireModulePermission('Sales Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await cancelSalesOrder(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/convert-to-sale',
  requireModulePermission('Sales Orders', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const advanceAccountId = typeof req.body?.advanceAccountId === 'string' ? req.body.advanceAccountId : undefined;
    const sale = await convertSalesOrderToSale(req.firmId!, req.params.id, req.user!, { advanceAccountId });
    ok(res, sale, 201);
  }),
);

export const salesOrdersRouter: Router = router;
