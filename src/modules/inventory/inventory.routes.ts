import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok } from '../../common/http/response.js';
import { serialize, SerializeOptions } from '../../common/utils/serialize.js';
import { resolveImageUrl } from '../uploads/upload.service.js';
import { AppError } from '../../common/http/errors.js';
import { productRepository } from '../products/product.repository.js';
import { stockMovementRepository } from './inventory.repository.js';
import { stockIn, stockOut, adjustStock, transferStock, getProductHistory } from './inventory.service.js';
import { stockInSchema, stockOutSchema, adjustmentSchema, transferSchema, stockMovementQuerySchema } from './inventory.schema.js';

const PRODUCT_SER_OPT: SerializeOptions = {
  money: ['buyingPrice', 'sellingPrice', 'mrp'],
  nestedDocuments: ['image'],
};

function toDate(v?: string) {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

function serializeProductList(items: any[]) {
  const data = serialize(items, PRODUCT_SER_OPT);
  return Promise.all(
    data.map(async (p: any) => {
      if (p.image) p.image.url = await resolveImageUrl(p.image);
      return p;
    }),
  );
}

const router = Router({ mergeParams: true });

// Inventory overview (products with stock)
router.get(
  '/',
  requireModulePermission('Inventory', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.lowStock === 'true') {
      // quantity <= minStock (handled post-filter for simplicity)
    }
    const { items, total } = await productRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      searchFields: ['name', 'code'],
      sortAllowlist: { name: 1, code: 1, quantity: 1, createdAt: 1 },
    });
    let data = await serializeProductList(items);
    if (req.query.lowStock === 'true') {
      data = data.filter((p: any) => p.quantity <= (p.minStock ?? 0));
    }
    ok(res, data, 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

// Stock movements list
router.get(
  '/stock-movements',
  requireModulePermission('Inventory', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const q = stockMovementQuerySchema.parse(req.query);
    const extra: Record<string, any> = {};
    if (q.productId) extra.productId = q.productId;
    if (q.type) extra.type = q.type;
    const { items, total } = await stockMovementRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      dateField: 'movementDate',
      sortAllowlist: { movementDate: 1, createdAt: 1, type: 1 },
      defaultSort: { createdAt: -1 },
    });
    const data = serialize(items, { dates: ['createdAt', 'updatedAt', 'movementDate'] });
    ok(res, data, 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

// Stock in
router.post(
  '/stock-in',
  requireModulePermission('Inventory', 'create'),
  validateRequest({ body: stockInSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await stockIn(req.firmId!, req.user!, {
      ...req.body,
      movementDate: toDate(req.body.movementDate),
    });
    const data = serialize(result.product, PRODUCT_SER_OPT);
    if (data.image) data.image.url = await resolveImageUrl(data.image);
    ok(res, { product: data, movement: serialize(result.movement, { dates: ['movementDate', 'createdAt'] }) }, 201);
  }),
);

// Stock out
router.post(
  '/stock-out',
  requireModulePermission('Inventory', 'create'),
  validateRequest({ body: stockOutSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await stockOut(req.firmId!, req.user!, {
      ...req.body,
      movementDate: toDate(req.body.movementDate),
    });
    const data = serialize(result.product, PRODUCT_SER_OPT);
    if (data.image) data.image.url = await resolveImageUrl(data.image);
    ok(res, { product: data, movement: serialize(result.movement, { dates: ['movementDate', 'createdAt'] }) }, 201);
  }),
);

// Adjustment
router.post(
  '/adjustments',
  requireModulePermission('Inventory', 'edit'),
  validateRequest({ body: adjustmentSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await adjustStock(req.firmId!, req.user!, {
      ...req.body,
      movementDate: toDate(req.body.movementDate),
    });
    const data = serialize(result.product, PRODUCT_SER_OPT);
    if (data.image) data.image.url = await resolveImageUrl(data.image);
    ok(res, { product: data, movement: serialize(result.movement, { dates: ['movementDate', 'createdAt'] }) }, 201);
  }),
);

// Transfer
router.post(
  '/transfers',
  requireModulePermission('Inventory', 'create'),
  validateRequest({ body: transferSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const result = await transferStock(req.firmId!, req.user!, {
      ...req.body,
      movementDate: toDate(req.body.movementDate),
    });
    const from = serialize(result.from, PRODUCT_SER_OPT);
    const to = serialize(result.to, PRODUCT_SER_OPT);
    ok(
      res,
      {
        from: from,
        to: to,
        movementOut: serialize(result.movementOut, { dates: ['movementDate', 'createdAt'] }),
        movementIn: serialize(result.movementIn, { dates: ['movementDate', 'createdAt'] }),
      },
      201,
    );
  }),
);

// Product stock history (also surfaced under /products/:productId/stock-history)
router.get(
  '/products/:productId/history',
  requireModulePermission('Inventory', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { product, movements } = await getProductHistory(req.firmId!, req.params.productId);
    const p = serialize(product, PRODUCT_SER_OPT);
    if (p.image) p.image.url = await resolveImageUrl(p.image);
    ok(res, { product: p, movements: serialize(movements, { dates: ['movementDate', 'createdAt'] }) });
  }),
);

export const inventoryRouter: Router = router;
