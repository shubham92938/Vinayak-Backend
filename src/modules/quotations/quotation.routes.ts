import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { quotationRepository, QUOTATION_SER_OPT } from './quotation.repository.js';
import {
  createQuotation,
  acceptQuotation,
  rejectQuotation,
  sendQuotation,
  convertQuotationToOrder,
} from './quotation.service.js';
import { salesOrderRepository, SALES_ORDER_SER_OPT } from '../sales-orders/sales-order.repository.js';

function shape(data: any) {
  if (data?.items) data.items.forEach((i: any) => (i.qty = i.quantity));
  return data;
}

const createSchema = z.object({
  customerId: z.string().min(1),
  items: z.array(z.object({ productId: z.string(), quantity: z.number().positive(), price: z.number().min(0).optional(), taxPct: z.number().min(0).max(100).optional(), discount: z.number().min(0).optional() })).min(1),
  discount: z.number().min(0).optional().default(0),
  quotationDate: z.string().datetime().optional().or(z.string().optional()),
  expiryDate: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
});

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Quotations', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.customerId) extra.customerId = req.query.customerId;
    if (req.query.status) extra.status = req.query.status;
    const { items, total } = await quotationRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      dateField: 'quotationDate',
      searchFields: ['number', 'notes'],
      sortAllowlist: { number: 1, total: 1, status: 1, createdAt: 1 },
    });
    ok(res, serialize(items, QUOTATION_SER_OPT).map(shape), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.get(
  '/:id',
  requireModulePermission('Quotations', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await quotationRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Quotation not found');
    ok(res, shape(serialize(doc, QUOTATION_SER_OPT)));
  }),
);

router.post(
  '/',
  requireModulePermission('Quotations', 'create'),
  validateRequest({ body: createSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await createQuotation(req.firmId!, req.user!, req.body)), 201);
  }),
);

router.patch(
  '/:id',
  requireModulePermission('Quotations', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await quotationRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Quotation not found');
    const updated = await quotationRepository.update(req.firmId!, req.params.id, { notes: req.body.notes ?? doc.notes, updatedBy: req.user!.id });
    ok(res, shape(serialize(updated, QUOTATION_SER_OPT)));
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Quotations', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await quotationRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Quotation not found');
    if (!['Draft', 'Cancelled', 'Rejected'].includes(doc.status)) {
      throw AppError.invalidStatusTransition('Delete is only allowed for draft, rejected or cancelled quotations');
    }
    await quotationRepository.softDelete(req.firmId!, req.params.id);
    noContent(res);
  }),
);

router.post(
  '/:id/accept',
  requireModulePermission('Quotations', 'approve'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await acceptQuotation(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/reject',
  requireModulePermission('Quotations', 'approve'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await rejectQuotation(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/send',
  requireModulePermission('Quotations', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, shape(await sendQuotation(req.firmId!, req.params.id)));
  }),
);

router.post(
  '/:id/convert-to-order',
  requireModulePermission('Quotations', 'approve'),
  asyncHandler(async (req: Request, res: Response) => {
    const order = await convertQuotationToOrder(req.firmId!, req.params.id, req.user!);
    ok(res, shape(order), 201);
  }),
);

export const quotationsRouter: Router = router;
