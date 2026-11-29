import { Router, Request } from 'express';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { AppError } from '../../common/http/errors.js';
import { priceListRepository } from './price-list.repository.js';
import { priceListCreateSchema, priceListUpdateSchema, normalizePriceList } from './price-list.schema.js';
import { productRepository } from '../products/product.repository.js';

const router = createCrudRoutes({
  basePath: '/price-lists',
  module: 'Price List',
  repo: priceListRepository,
  createSchema: priceListCreateSchema,
  updateSchema: priceListUpdateSchema,
  sortAllowlist: { name: 1, status: 1, createdAt: 1 },
  searchFields: ['name'],
  moneyArrays: [{ path: 'items', fields: ['price', 'discount'] }],
  beforeCreate: async (body, req: Request) => {
    const normalized = normalizePriceList(body);
    if (normalized.items?.length) {
      for (const it of normalized.items) {
        const p = await productRepository.findById(req.firmId!, it.productId);
        if (!p) throw AppError.notFound(`Product ${it.productId} does not belong to this firm`);
      }
    }
    return normalized;
  },
  beforeUpdate: async (body, _doc, req: Request) => {
    const normalized = normalizePriceList(body);
    if (normalized.items?.length) {
      for (const it of normalized.items) {
        const p = await productRepository.findById(req.firmId!, it.productId);
        if (!p) throw AppError.notFound(`Product ${it.productId} does not belong to this firm`);
      }
    }
    return normalized;
  },
});

export const priceListsRouter: Router = router;
