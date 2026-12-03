import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireModulePermission } from '../../middleware/permission.middleware.js';
import { ok } from '../../common/http/response.js';
import { toRupees } from '../../common/money/index.js';
import { productRepository } from '../products/product.repository.js';
import { customerRepository } from '../customers/customer.repository.js';
import { vendorRepository } from '../vendors/vendor.repository.js';
import { accountRepository } from '../accounts/account.repository.js';
import { saleRepository } from '../sales/sale.repository.js';
import { purchaseRepository } from '../purchases/purchase.repository.js';
import { salesOrderRepository } from '../sales-orders/sales-order.repository.js';
import { purchaseOrderRepository } from '../purchase-orders/purchase-order.repository.js';
import { transactionRepository } from '../transactions/transaction.repository.js';
import { SaleModel } from '../sales/sale.model.js';
import { PurchaseModel } from '../purchases/purchase.model.js';
import { TransactionModel } from '../transactions/transaction.model.js';
import { ProductModel } from '../products/product.model.js';

const router = Router({ mergeParams: true });

async function summary(firmId: string) {
  const [products, customers, vendors, accounts, sales, purchases, salesOrders, purchaseOrders] = await Promise.all([
    productRepository.count(firmId),
    customerRepository.count(firmId),
    vendorRepository.count(firmId),
    accountRepository.count(firmId),
    saleRepository.count(firmId, { status: { $ne: 'Cancelled' } }),
    purchaseRepository.count(firmId, { status: { $ne: 'Cancelled' } }),
    salesOrderRepository.count(firmId, { status: { $ne: 'Cancelled' } }),
    purchaseOrderRepository.count(firmId, { status: { $ne: 'Cancelled' } }),
  ]);

  const receivableAgg = await customerRepository.modelRef.aggregate([
    { $match: { firmId, isDeleted: false } },
    { $group: { _id: null, total: { $sum: '$currentBalance' } } },
  ]);
  const payableAgg = await vendorRepository.modelRef.aggregate([
    { $match: { firmId, isDeleted: false } },
    { $group: { _id: null, total: { $sum: '$currentBalance' } } },
  ]);
  const salesAgg = await SaleModel.aggregate([
    { $match: { firmId, isDeleted: false, status: { $ne: 'Cancelled' } } },
    { $group: { _id: null, total: { $sum: '$total' }, due: { $sum: '$due' } } },
  ]);
  const purchasesAgg = await PurchaseModel.aggregate([
    { $match: { firmId, isDeleted: false, status: { $ne: 'Cancelled' } } },
    { $group: { _id: null, total: { $sum: '$total' }, due: { $sum: '$due' } } },
  ]);

  return {
    counts: { products, customers, vendors, accounts, sales, purchases, salesOrders, purchaseOrders },
    receivable: toRupees(receivableAgg[0]?.total ?? 0),
    payable: toRupees(payableAgg[0]?.total ?? 0),
    salesTotal: toRupees(salesAgg[0]?.total ?? 0),
    salesDue: toRupees(salesAgg[0]?.due ?? 0),
    purchaseTotal: toRupees(purchasesAgg[0]?.total ?? 0),
    purchaseDue: toRupees(purchasesAgg[0]?.due ?? 0),
  };
}

router.get(
  '/summary',
  requireModulePermission('Dashboard', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    ok(res, await summary(req.firmId!));
  }),
);

router.get(
  '/sales-chart',
  requireModulePermission('Dashboard', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const months = parseInt((req.query.months as string) ?? '12', 10);
    const end = new Date();
    const start = new Date(end.getFullYear(), end.getMonth() - (months - 1), 1);
    const data = await SaleModel.aggregate([
      { $match: { firmId: req.firmId!, isDeleted: false, status: { $ne: 'Cancelled' }, saleDate: { $gte: start, $lte: end } } },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$saleDate' } },
          total: { $sum: '$total' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    ok(res, data.map((d) => ({ month: d._id, total: toRupees(d.total), count: d.count })));
  }),
);

router.get(
  '/inventory-alerts',
  requireModulePermission('Dashboard', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const products = await ProductModel.find({
      firmId: req.firmId!,
      isDeleted: false,
      $expr: { $lte: ['$quantity', '$minStock'] },
      status: 'active',
    }).limit(50);
    ok(res, products.map((p) => ({ id: String(p._id), name: p.name, code: p.code, quantity: p.quantity, minStock: p.minStock })));
  }),
);

router.get(
  '/pending-orders',
  requireModulePermission('Dashboard', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const so = await salesOrderRepository.list({
      firmId: req.firmId!,
      query: { page: 1, pageSize: 10, sortOrder: -1, sortBy: 'createdAt' } as any,
      extraFilter: { status: { $in: ['Confirmed', 'Partially Fulfilled'] } },
    });
    const po = await purchaseOrderRepository.list({
      firmId: req.firmId!,
      query: { page: 1, pageSize: 10, sortOrder: -1, sortBy: 'createdAt' } as any,
      extraFilter: { status: { $in: ['Confirmed', 'Partially Received'] } },
    });
    ok(res, {
      salesOrders: so.items.map((o: any) => ({ id: String(o._id), number: o.number, status: o.status, total: o.total / 100 })),
      purchaseOrders: po.items.map((o: any) => ({ id: String(o._id), number: o.number, status: o.status, total: o.total / 100 })),
    });
  }),
);

router.get(
  '/recent-transactions',
  requireModulePermission('Dashboard', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { items } = await transactionRepository.list({
      firmId: req.firmId!,
      query: { page: 1, pageSize: 10, sortOrder: -1, sortBy: 'createdAt' } as any,
    });
    ok(res, items.map((t: any) => ({ id: String(t._id), type: t.type, amount: t.amount / 100, date: t.date, description: t.description })));
  }),
);

export const dashboardRouter: Router = router;
