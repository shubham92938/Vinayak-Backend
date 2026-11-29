import { Router, Request } from 'express';
import { openingBalanceHooks } from '../../common/crud/opening-balance.js';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { AppError } from '../../common/http/errors.js';
import { vendorRepository } from './vendor.repository.js';
import { vendorCreateSchema, vendorUpdateSchema } from './vendor.schema.js';

const balanceHooks = openingBalanceHooks(vendorRepository);

const router = createCrudRoutes({
  basePath: '/vendors',
  module: 'Vendors',
  repo: vendorRepository,
  createSchema: vendorCreateSchema,
  updateSchema: vendorUpdateSchema,
  sortAllowlist: { name: 1, code: 1, currentBalance: 1, createdAt: 1 },
  searchFields: ['name', 'code', 'phone', 'email', 'gstin'],
  moneyFields: ['openingBalance', 'currentBalance'],
  beforeCreate: async (body, req: Request) => {
    if (await vendorRepository.codeExists(req.firmId!, body.code)) {
      throw AppError.duplicate('A vendor with this code already exists in the firm');
    }
    balanceHooks.onCreate(body);
    return body;
  },
  beforeUpdate: async (body, doc, req: Request) => {
    if (body.code && (await vendorRepository.codeExists(req.firmId!, body.code, doc.id))) {
      throw AppError.duplicate('A vendor with this code already exists in the firm');
    }
    await balanceHooks.onUpdate(body, doc, req.firmId!);
    return body;
  },
});

export const vendorsRouter: Router = router;
