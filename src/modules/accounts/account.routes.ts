import { Router, Request } from 'express';
import { openingBalanceHooks } from '../../common/crud/opening-balance.js';
import { createCrudRoutes } from '../../common/crud/crud.routes.js';
import { accountRepository } from './account.repository.js';
import { accountCreateSchema, accountUpdateSchema } from './account.schema.js';

const balanceHooks = openingBalanceHooks(accountRepository);

const router = createCrudRoutes({
  basePath: '/accounts',
  module: 'Balance',
  repo: accountRepository,
  createSchema: accountCreateSchema,
  updateSchema: accountUpdateSchema,
  sortAllowlist: { name: 1, type: 1, currentBalance: 1, createdAt: 1 },
  searchFields: ['name', 'type', 'bankName', 'accountNumber'],
  // 'Balance' permission governs accounts.
  moneyFields: ['openingBalance', 'currentBalance'],
  beforeCreate: (body) => balanceHooks.onCreate(body),
  beforeUpdate: (body, doc, req: Request) => balanceHooks.onUpdate(body, doc, req.firmId!),
});

export const accountsRouter: Router = router;
