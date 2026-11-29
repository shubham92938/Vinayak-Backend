import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { purchaseRepository, PURCHASE_SER_OPT } from './purchase.repository.js';
import { createPurchase, cancelPurchase } from './purchase.service.js';
import { createPurchaseSchema, updatePurchaseSchema, purchasePaymentSchema } from './purchase.schema.js';
import { recordPurchasePayment } from '../finance/finance.service.js';
import { PaymentOutModel } from '../finance/models.js';
import { FirmModel } from '../firms/firm.model.js';

function shapePurchase(data: any) {
  if (data?.items) data.items.forEach((i: any) => (i.qty = i.quantity));
  return data;
}

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Purchases', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.vendorId) extra.vendorId = req.query.vendorId;
    if (query.fromDate || query.toDate) {
      const range: any = {};
      if (query.fromDate) range.$gte = query.fromDate;
      if (query.toDate) {
        const end = new Date(query.toDate);
        end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
      extra.purchaseDate = range;
    }
    const { items, total } = await purchaseRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      dateField: 'purchaseDate',
      searchFields: ['number', 'vendorInvoiceNumber', 'notes'],
      sortAllowlist: { number: 1, total: 1, purchaseDate: 1, status: 1, createdAt: 1 },
      defaultSort: { purchaseDate: -1 },
    });
    ok(res, serialize(items, PURCHASE_SER_OPT).map(shapePurchase), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.get(
  '/:id',
  requireModulePermission('Purchases', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase not found');
    ok(res, shapePurchase(serialize(doc, PURCHASE_SER_OPT)));
  }),
);

router.post(
  '/',
  requireModulePermission('Purchases', 'create'),
  validateRequest({ body: createPurchaseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await createPurchase({ firmId: req.firmId!, user: req.user!, ...req.body });
    ok(res, shapePurchase(data), 201);
  }),
);

router.patch(
  '/:id',
  requireModulePermission('Purchases', 'edit'),
  validateRequest({ body: updatePurchaseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase not found');
    const updated = await purchaseRepository.update(req.firmId!, req.params.id, { ...req.body, updatedBy: req.user!.id });
    ok(res, shapePurchase(serialize(updated, PURCHASE_SER_OPT)));
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Purchases', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase not found');
    if (!['Cancelled', 'Draft'].includes(doc.status)) {
      throw AppError.invalidStatusTransition('Delete is only allowed for cancelled or draft purchases');
    }
    await purchaseRepository.softDelete(req.firmId!, req.params.id);
    noContent(res);
  }),
);

router.post(
  '/:id/cancel',
  requireModulePermission('Purchases', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await cancelPurchase(req.firmId!, req.params.id, req.user!);
    ok(res, shapePurchase(data));
  }),
);

router.post(
  '/:id/payments',
  requireModulePermission('Payment Out', 'create'),
  validateRequest({ body: purchasePaymentSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await recordPurchasePayment(req.firmId!, req.user!, req.params.id, req.body);
    ok(res, { payment: serialize(result.payment, { money: ['amount'] }), purchaseId: result.purchaseId }, 201);
  }),
);

router.get(
  '/:id/payments',
  requireModulePermission('Payment Out', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const items = await PaymentOutModel.find({
      firmId: req.firmId!,
      purchaseId: req.params.id,
      isDeleted: false,
    }).sort({ createdAt: -1 });
    ok(res, serialize(items, { money: ['amount'] }));
  }),
);

router.get(
  '/:id/print-data',
  requireModulePermission('Purchases', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await purchaseRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Purchase not found');
    const firm = await FirmModel.findOne({ _id: req.firmId!, isDeleted: false });
    ok(res, { purchase: shapePurchase(serialize(doc, PURCHASE_SER_OPT)), firm: firm ? serialize(firm) : null });
  }),
);

export const purchasesRouter: Router = router;
