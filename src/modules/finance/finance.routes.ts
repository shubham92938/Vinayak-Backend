import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../../middleware/async-handler.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { parseListQuery, dateFilter } from '../../common/pagination/index.js';
import { ok } from '../../common/http/response.js';
import { serialize } from '../../common/utils/serialize.js';
import { AppError } from '../../common/http/errors.js';
import { accountRepository } from '../accounts/account.repository.js';
import { transactionRepository } from '../transactions/transaction.repository.js';
import { SaleModel } from '../sales/sale.model.js';
import { PurchaseModel } from '../purchases/purchase.model.js';
import { ExpenseModel } from './models.js';
import { createPaymentIn, createPaymentOut, createExpense, createFundTransfer, recordSalePayment, recordPurchasePayment } from './finance.service.js';
import { saleRepository } from '../sales/sale.repository.js';
import { purchaseRepository } from '../purchases/purchase.repository.js';
import { toRupees } from '../../common/money/index.js';

const paymentInSchema = z.object({
  customerId: z.string().min(1).optional(),
  invoiceId: z.string().min(1).optional(),
  accountId: z.string().min(1),
  amount: z.number().positive(),
  paymentDate: z.string().datetime().optional().or(z.string().optional()),
  mode: z.string().max(40).optional().default('Cash'),
  notes: z.string().max(2000).optional().default(''),
}).refine((b) => b.customerId || b.invoiceId, { message: 'customerId or invoiceId is required', path: ['customerId'] });

const paymentOutSchema = z.object({
  vendorId: z.string().min(1).optional(),
  purchaseId: z.string().min(1).optional(),
  accountId: z.string().min(1),
  amount: z.number().positive(),
  paymentDate: z.string().datetime().optional().or(z.string().optional()),
  mode: z.string().max(40).optional().default('Cash'),
  notes: z.string().max(2000).optional().default(''),
}).refine((b) => b.vendorId || b.purchaseId, { message: 'vendorId or purchaseId is required', path: ['vendorId'] });

const expenseSchema = z.object({
  type: z.string().min(1).max(60),
  category: z.string().max(60).optional().default(''),
  description: z.string().max(500).optional().default(''),
  amount: z.number().positive(),
  mode: z.string().max(40).optional().default('Cash'),
  accountId: z.string().min(1),
  expenseDate: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
});

const fundTransferSchema = z.object({
  fromAccountId: z.string().min(1),
  toAccountId: z.string().min(1),
  amount: z.number().positive(),
  transferDate: z.string().datetime().optional().or(z.string().optional()),
  notes: z.string().max(2000).optional().default(''),
});

const router = Router({ mergeParams: true });

// Transactions
router.get(
  '/transactions',
  requireModulePermission('Transactions', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.accountId) extra.accountId = req.query.accountId;
    if (req.query.customerId) extra.customerId = req.query.customerId;
    if (req.query.vendorId) extra.vendorId = req.query.vendorId;
    if (req.query.type) extra.type = req.query.type;
    const { items, total } = await transactionRepository.list({
      firmId: req.firmId!,
      query,
      extraFilter: extra,
      searchFields: ['description', 'transactionNumber'],
      sortAllowlist: { amount: 1, date: 1, type: 1, createdAt: 1 },
      defaultSort: { date: -1 },
    });
    ok(res, serialize(items, { money: ['amount', 'debit', 'credit', 'balance'] }), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

// Account balances
router.get(
  '/balance',
  requireModulePermission('Balance', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const accounts = await accountRepository.list({
      firmId: req.firmId!,
      query: parseListQuery(req),
      searchFields: ['name', 'bankName'],
      sortAllowlist: { name: 1, currentBalance: 1, createdAt: 1 },
    });
    const data = serialize(accounts.items, { money: ['openingBalance', 'currentBalance'] });
    const totalBalance = data.reduce((s: number, a: any) => s + a.currentBalance, 0);
    ok(res, { accounts: data, totalBalance, totalAccounts: accounts.total });
  }),
);

// Payments In
router.get(
  '/payments-in',
  requireModulePermission('Payment In', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { PaymentInModel } = await import('./models.js');
    const query = parseListQuery(req);
    const filter: Record<string, any> = { firmId: req.firmId!, isDeleted: false, ...dateFilter({ fromDate: query.fromDate, toDate: query.toDate }, 'paymentDate') };
    if (query.customerId) filter.customerId = query.customerId;
    if (typeof req.query.accountId === 'string') filter.accountId = req.query.accountId;
    const items = await PaymentInModel.find(filter).sort({ paymentDate: -1, createdAt: -1 }).skip((query.page - 1) * query.pageSize).limit(query.pageSize);
    const total = await PaymentInModel.countDocuments(filter);
    ok(res, serialize(items, { money: ['amount'] }), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.post(
  '/payments-in',
  requireModulePermission('Payment In', 'create'),
  validateRequest({ body: paymentInSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    // Invoice-linked receipts go through the guarded sale-payment flow
    // (updates paid/due/status, rejects overpayment).
    if (req.body.invoiceId) {
      const sale = await saleRepository.findById(req.firmId!, req.body.invoiceId);
      if (!sale) throw AppError.notFound('Invoice not found');
      if (req.body.customerId && req.body.customerId !== sale.customerId) throw AppError.validation('Customer does not match the invoice');
      const result = await recordSalePayment(req.firmId!, req.user!, req.body.invoiceId, req.body);
      return ok(res, serialize(result.payment, { money: ['amount'] }), 201);
    }
    const payment = await createPaymentIn(req.firmId!, req.user!, req.body);
    ok(res, serialize(payment, { money: ['amount'] }), 201);
  }),
);

// Payments Out
router.get(
  '/payments-out',
  requireModulePermission('Payment Out', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { PaymentOutModel } = await import('./models.js');
    const query = parseListQuery(req);
    const filter: Record<string, any> = { firmId: req.firmId!, isDeleted: false, ...dateFilter({ fromDate: query.fromDate, toDate: query.toDate }, 'paymentDate') };
    if (query.vendorId) filter.vendorId = query.vendorId;
    if (typeof req.query.accountId === 'string') filter.accountId = req.query.accountId;
    const items = await PaymentOutModel.find(filter).sort({ paymentDate: -1, createdAt: -1 }).skip((query.page - 1) * query.pageSize).limit(query.pageSize);
    const total = await PaymentOutModel.countDocuments(filter);
    ok(res, serialize(items, { money: ['amount'] }), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.post(
  '/payments-out',
  requireModulePermission('Payment Out', 'create'),
  validateRequest({ body: paymentOutSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    if (req.body.purchaseId) {
      const purchase = await purchaseRepository.findById(req.firmId!, req.body.purchaseId);
      if (!purchase) throw AppError.notFound('Purchase not found');
      if (req.body.vendorId && req.body.vendorId !== purchase.vendorId) throw AppError.validation('Vendor does not match the purchase');
      const result = await recordPurchasePayment(req.firmId!, req.user!, req.body.purchaseId, req.body);
      return ok(res, serialize(result.payment, { money: ['amount'] }), 201);
    }
    const payment = await createPaymentOut(req.firmId!, req.user!, req.body);
    ok(res, serialize(payment, { money: ['amount'] }), 201);
  }),
);

// Expenses
router.get(
  '/expenses',
  requireModulePermission('Expenses', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const query = parseListQuery(req);
    const extra: Record<string, any> = {};
    if (req.query.type) extra.type = req.query.type;
    if (req.query.status) extra.status = req.query.status;
    if (query.fromDate || query.toDate) {
      const range: any = {};
      if (query.fromDate) range.$gte = query.fromDate;
      if (query.toDate) {
        const end = new Date(query.toDate);
        end.setHours(23, 59, 59, 999);
        range.$lte = end;
      }
      extra.expenseDate = range;
    }
    const list = await ExpenseModel.find({ firmId: req.firmId!, isDeleted: false, ...extra })
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.pageSize)
      .limit(query.pageSize);
    const count = await ExpenseModel.countDocuments({ firmId: req.firmId!, isDeleted: false, ...extra });
    ok(res, serialize(list, { money: ['amount'] }), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total: count,
      totalPages: Math.ceil(count / query.pageSize) || 1,
    });
  }),
);

router.post(
  '/expenses',
  requireModulePermission('Expenses', 'create'),
  validateRequest({ body: expenseSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const expense = await createExpense(req.firmId!, req.user!, req.body);
    ok(res, serialize(expense, { money: ['amount'] }), 201);
  }),
);

router.patch(
  '/expenses/:id',
  requireModulePermission('Expenses', 'edit'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await ExpenseModel.findOne({ _id: req.params.id, firmId: req.firmId!, isDeleted: false });
    if (!doc) throw AppError.notFound('Expense not found');
    if (doc.status === 'cancelled') throw AppError.invalidStatusTransition('Cannot edit a cancelled expense');
    const allowed = ['type', 'category', 'description', 'notes', 'mode'];
    const patch: any = {};
    for (const k of allowed) if (req.body[k] !== undefined) patch[k] = req.body[k];
    patch.updatedBy = req.user!.id;
    const updated = await ExpenseModel.findOneAndUpdate({ _id: doc._id }, { $set: patch }, { new: true });
    ok(res, serialize(updated, { money: ['amount'] }));
  }),
);

router.delete(
  '/expenses/:id',
  requireModulePermission('Expenses', 'delete'),
  asyncHandler(async (req: Request, res: Response) => {
    const doc = await ExpenseModel.findOne({ _id: req.params.id, firmId: req.firmId!, isDeleted: false });
    if (!doc) throw AppError.notFound('Expense not found');
    await ExpenseModel.findOneAndUpdate({ _id: doc._id }, { $set: { isDeleted: true, deletedAt: new Date(), status: 'cancelled' } });
    // Reverse the account impact.
    const { accountRepository } = await import('../accounts/account.repository.js');
    await accountRepository.adjustBalance(req.firmId!, doc.accountId, doc.amount);
    ok(res, { success: true });
  }),
);

// Fund transfers
router.get(
  '/fund-transfers',
  requireModulePermission('Fund Transfers', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { FundTransferModel } = await import('./models.js');
    const query = parseListQuery(req);
    const items = await FundTransferModel.find({ firmId: req.firmId!, isDeleted: false }).sort({ createdAt: -1 }).skip((query.page - 1) * query.pageSize).limit(query.pageSize);
    const total = await FundTransferModel.countDocuments({ firmId: req.firmId!, isDeleted: false });
    ok(res, serialize(items, { money: ['amount'] }), 200, {
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.ceil(total / query.pageSize) || 1,
    });
  }),
);

router.post(
  '/fund-transfers',
  requireModulePermission('Fund Transfers', 'create'),
  validateRequest({ body: fundTransferSchema }),
  asyncHandler(async (req: Request, res: Response) => {
    const transfer = await createFundTransfer(req.firmId!, req.user!, req.body);
    ok(res, serialize(transfer, { money: ['amount'] }), 201);
  }),
);

// Profit & Loss
router.get(
  '/profit-loss',
  requireModulePermission('Profit & Loss', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const from = req.query.fromDate ? new Date(req.query.fromDate as string) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.toDate ? new Date(req.query.toDate as string) : new Date();
    to.setHours(23, 59, 59, 999);

    const saleAgg = await SaleModel.aggregate([
      { $match: { firmId: req.firmId!, isDeleted: false, status: { $ne: 'Cancelled' }, saleDate: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
    ]);
    const purchaseAgg = await PurchaseModel.aggregate([
      { $match: { firmId: req.firmId!, isDeleted: false, status: { $ne: 'Cancelled' }, purchaseDate: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: '$total' }, count: { $sum: 1 } } },
    ]);
    const expenseAgg = await ExpenseModel.aggregate([
      { $match: { firmId: req.firmId!, isDeleted: false, status: 'active', expenseDate: { $gte: from, $lte: to } } },
      { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]);

    const revenue = saleAgg[0]?.total ?? 0;
    const cogs = purchaseAgg[0]?.total ?? 0;
    const expenses = expenseAgg[0]?.total ?? 0;
    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - expenses;

    ok(res, {
      period: { from: from.toISOString(), to: to.toISOString() },
      revenue: toRupees(revenue),
      cogs: toRupees(cogs),
      grossProfit: toRupees(grossProfit),
      expenses: toRupees(expenses),
      netProfit: toRupees(netProfit),
      counts: { sales: saleAgg[0]?.count ?? 0, purchases: purchaseAgg[0]?.count ?? 0, expenses: expenseAgg[0]?.count ?? 0 },
    });
  }),
);

export const financeRouter: Router = router;
