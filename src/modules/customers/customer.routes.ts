import { Router, Request, Response } from 'express';
import { openingBalanceHooks } from '../../common/crud/opening-balance.js';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { AppError } from '../../common/http/errors.js';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { ok } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { customerRepository } from './customer.repository.js';
import { customerCreateSchema, customerUpdateSchema, customerQuerySchema } from './customer.schema.js';
import { transactionRepository } from '../transactions/transaction.repository.js';

const balanceHooks = openingBalanceHooks(customerRepository);

const router = createCrudRoutes({
  basePath: '/customers',
  module: 'Customers',
  repo: customerRepository,
  createSchema: customerCreateSchema,
  updateSchema: customerUpdateSchema,
  sortAllowlist: { name: 1, code: 1, city: 1, currentBalance: 1, createdAt: 1 },
  searchFields: ['name', 'code', 'phone', 'email', 'city', 'gstin'],
  extraQuerySchema: customerQuerySchema,
  moneyFields: ['openingBalance', 'currentBalance', 'creditLimit'],
  beforeCreate: async (body, req: Request) => {
    if (await customerRepository.codeExists(req.firmId!, body.code)) {
      throw AppError.duplicate('A customer with this code already exists in the firm');
    }
    balanceHooks.onCreate(body);
    return body;
  },
  beforeUpdate: async (body, doc, req: Request) => {
    if (body.code && (await customerRepository.codeExists(req.firmId!, body.code, doc.id))) {
      throw AppError.duplicate('A customer with this code already exists in the firm');
    }
    await balanceHooks.onUpdate(body, doc, req.firmId!);
    return body;
  },
});

// Customer balance
router.get(
  '/:id/balance',
  requireModulePermission('Customers', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await customerRepository.findById(req.firmId!, req.params.id);
    if (!doc) throw AppError.notFound('Customer not found');
    ok(res, {
      id: doc.id,
      currentBalance: doc.currentBalance / 100,
      creditLimit: doc.creditLimit / 100,
      openingBalance: doc.openingBalance / 100,
    });
  }),
);

// Customer transaction history
router.get(
  '/:id/history',
  requireModulePermission('Customers', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const { items, total } = await transactionRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: { customerId: req.params.id },
      sortAllowlist: { date: 1, createdAt: 1 },
      defaultSort: { createdAt: -1 },
    });
    const data = serialize(items, { money: ['amount', 'debit', 'credit', 'balance'] });
    ok(res, data, 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

export const customersRouter: Router = router;
