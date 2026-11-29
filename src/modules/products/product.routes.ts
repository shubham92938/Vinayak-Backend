import { Router, Request, Response } from 'express';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { AppError } from '../../common/http/errors.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { makeUploader } from '../../middleware/upload.middleware.js';
import { ok } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { resolveImageUrl, processAndUploadImage, deleteStoredFile } from '../uploads/upload.service.js';
import { productRepository } from './product.repository.js';
import { CategoryModel } from '../categories/categories.model.js';
import { productCreateSchema, productUpdateSchema, productQuerySchema } from './product.schema.js';
import { getProductHistory } from '../inventory/inventory.service.js';

const PRODUCT_SER_OPT = {
  money: ['buyingPrice', 'sellingPrice', 'mrp'],
  nestedDocuments: ['image'],
};

async function validateCategory(firmId: string, categoryId?: string | null) {
  if (categoryId === undefined || categoryId === null) return;
  const cat = await CategoryModel.findOne({ _id: categoryId, firmId, isDeleted: false });
  if (!cat) throw AppError.notFound('Category does not belong to this firm');
}

const router = createCrudRoutes({
  basePath: '/products',
  module: 'Products',
  repo: productRepository,
  createSchema: productCreateSchema,
  updateSchema: productUpdateSchema,
  sortAllowlist: { name: 1, code: 1, quantity: 1, status: 1, createdAt: 1 },
  searchFields: ['name', 'code', 'description'],
  extraQuerySchema: productQuerySchema,
  moneyFields: ['buyingPrice', 'sellingPrice', 'mrp'],
  imageField: 'image',
  beforeCreate: async (body, req: Request) => {
    if (await productRepository.codeExists(req.firmId!, body.code)) {
      throw AppError.duplicate('A product with this code already exists in the firm');
    }
    await validateCategory(req.firmId!, body.categoryId ?? null);
    return body;
  },
  beforeUpdate: async (body, doc, req: Request) => {
    if (body.code && (await productRepository.codeExists(req.firmId!, body.code, doc.id))) {
      throw AppError.duplicate('A product with this code already exists in the firm');
    }
    if (body.categoryId !== undefined) await validateCategory(req.firmId!, body.categoryId);
    return body;
  },
});

// Product image upload
router.post(
  '/:id/image',
  requireModulePermission('Products', 'edit'),
  makeUploader({ field: 'file' }),
  asyncHandler(async (req: Request, res: Response) => {
    const product = await productRepository.findById(req.firmId!, req.params.id);
    if (!product) throw AppError.notFound('Product not found');
    if (!req.file) throw AppError.fileInvalid('No image file provided');
    const meta = await processAndUploadImage(req.file, {
      firmId: req.firmId!,
      entityType: 'products',
      entityId: req.params.id,
      previousStoragePath: product.image?.storagePath,
      uploadedBy: req.user!.id,
    });
    const updated = await productRepository.update(req.firmId!, req.params.id, {
      image: meta,
      updatedBy: req.user!.id,
    });
    const data = serialize(updated, PRODUCT_SER_OPT);
    if (data.image) data.image.url = await resolveImageUrl(data.image);
    ok(res, data);
  }),
);

// Product image delete
router.delete(
  '/:id/image',
  requireModulePermission('Products', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const product = await productRepository.findById(req.firmId!, req.params.id);
    if (!product) throw AppError.notFound('Product not found');
    await deleteStoredFile(product.image?.storagePath);
    const updated = await productRepository.update(req.firmId!, req.params.id, {
      image: null,
      updatedBy: req.user!.id,
    });
    const data = serialize(updated, PRODUCT_SER_OPT);
    ok(res, data);
  }),
);

// Stock history (delegates to inventory)
router.get(
  '/:id/stock-history',
  requireModulePermission('Inventory', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { product, movements } = await getProductHistory(req.firmId!, req.params.id);
    const p = serialize(product, PRODUCT_SER_OPT);
    if (p.image) p.image.url = await resolveImageUrl(p.image);
    ok(res, { product: p, movements: serialize(movements, { dates: ['movementDate', 'createdAt'] }) });
  }),
);

export const productsRouter: Router = router;
