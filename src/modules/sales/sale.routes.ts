import { resolveImageUrl } from '../uploads/upload.service.js';
import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok, noContent } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { saleRepository, SALE_SER_OPT } from './sale.repository.js';
import { createSale, cancelSale } from './sale.service.js';
import { createSaleSchema, updateSaleSchema, salePaymentSchema } from './sale.schema.js';
import { recordSalePayment } from '../finance/finance.service.js';
import { PaymentInModel } from '../finance/models.js';
import { FirmModel } from '../firms/firm.model.js';
import { toPaise } from '../../common/money/index.js';

function shapeSale(data: any) {
  if (data?.items) data.items.forEach((i: any) => (i.qty = i.quantity));
  return data;
}

/**
 * Line items store the product image *storage path* (signed URLs expire, so they
 * are never persisted). Resolve fresh short-lived URLs for single-document reads.
 */
async function withItemImageUrls(data: any) {
  if (!Array.isArray(data?.items)) return data;
  await Promise.all(
    data.items.map(async (i: any) => {
      if (typeof i.image === 'string' && i.image && !/^https?:\/\//.test(i.image)) {
        i.imageUrl = await resolveImageUrl({ storagePath: i.image } as any);
      } else {
        i.imageUrl = i.image ?? null;
      }
    }),
  );
  return data;
}

const router = Router({ mergeParams: true });

router.get(
  '/',
  requireModulePermission('Sales', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.customerId) extra.customerId = req.query.customerId;
    if (req.query.type) extra.type = req.query.type;
    if (query.fromDate || query.toDate) {
      const range: any = {};
      if (query.fromDate) range.$gte = query.fromDate;
      if (query.toDate) {
        const end = new Date(query.toDate);
        end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
      extra.saleDate = range;
    }
    const { items, total } = await saleRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      dateField: 'saleDate',
      searchFields: ['number', 'documentNumber', 'notes'],
      sortAllowlist: { number: 1, total: 1, saleDate: 1, status: 1, createdAt: 1 },
      defaultSort: { saleDate: -1 },
    });
    const data = serialize(items, SALE_SER_OPT).map(shapeSale);
    ok(res, data, 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.get(
  '/:id',
  requireModulePermission('Sales', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await saleRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sale not found');
    ok(res, await withItemImageUrls(shapeSale(serialize(doc, SALE_SER_OPT))));
  }),
);

router.post(
  '/',
  requireModulePermission('Sales', 'create'),
  validateRequest({ body: createSaleSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await createSale({
      firmId: req.firmId!,
      user: req.user!,
      ...req.body,
    });
    ok(res, shapeSale(data), 201);
  }),
);

router.patch(
  '/:id',
  requireModulePermission('Sales', 'edit'),
  validateRequest({ body: updateSaleSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await saleRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sale not found');
    const updated = await saleRepository.update(req.firmId!, req.params.id, { ...req.body, updatedBy: req.user!.id });
    ok(res, shapeSale(serialize(updated, SALE_SER_OPT)));
  }),
);

router.delete(
  '/:id',
  requireModulePermission('Sales', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await saleRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sale not found');
    if (!['Cancelled', 'Draft'].includes(doc.status)) {
      throw AppError.invalidStatusTransition('Delete is only allowed for cancelled or draft sales');
    }
    await saleRepository.softDelete(req.firmId!, req.params.id);
    noContent(res);
  }),
);

router.post(
  '/:id/cancel',
  requireModulePermission('Sales', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const data = await cancelSale(req.firmId!, req.params.id, req.user!);
    ok(res, shapeSale(data));
  }),
);

router.post(
  '/:id/payments',
  requireModulePermission('Payment In', 'create'),
  validateRequest({ body: salePaymentSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await recordSalePayment(req.firmId!, req.user!, req.params.id, req.body);
    ok(res, { payment: serialize(result.payment, { money: ['amount'] }), saleId: result.saleId }, 201);
  }),
);

router.get(
  '/:id/payments',
  requireModulePermission('Payment In', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const items = await PaymentInModel.find({
      firmId: req.firmId!,
      invoiceId: req.params.id,
      isDeleted: false,
    }).sort({ createdAt: -1 });
    ok(res, serialize(items, { money: ['amount'] }));
  }),
);

router.get(
  '/:id/print-data',
  requireModulePermission('Sales', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await saleRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Sale not found');
    const firm = await FirmModel.findOne({ _id: req.firmId!, isDeleted: false });
    ok(res, {
      sale: await withItemImageUrls(shapeSale(serialize(doc, SALE_SER_OPT))),
      firm: firm ? serialize(firm) : null,
    });
  }),
);

export const salesRouter: Router = router;
