import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireModulePermission, requireExport } from '../../middleware/permission.middleware.js';
import { ok } from '../../common/http/response.js';
import { toRupees } from '../../common/money/index.js';
import { parseListQuery } from '../../common/pagination/index.js';
import { SaleModel } from '../sales/sale.model.js';
import { PurchaseModel } from '../purchases/purchase.model.js';
import { ExpenseModel } from '../finance/models.js';
import { TransactionModel } from '../transactions/transaction.model.js';
import { ProductModel } from '../products/product.model.js';
import { CustomerModel } from '../customers/customer.model.js';

const router = Router({ mergeParams: true });

function dateRange(req: Request) {
  const from = req.query.fromDate ? new Date(req.query.fromDate as string) : new Date(new Date().getFullYear(), 0, 1);
  const to = req.query.toDate ? new Date(req.query.toDate as string) : new Date();
  to.setHours(23, 59, 59, 999);
  return { from, to };
}

router.get(
  '/sales',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { from, to } = dateRange(req);
    const match: any = { firmId: req.firmId!, isDeleted: false, saleDate: { $gte: from, $lte: to } };
    if (req.query.customerId) match.customerId = req.query.customerId;
    // Cancelled documents are excluded unless a status is asked for explicitly.
    match.status = req.query.status ? req.query.status : { $ne: 'Cancelled' };
    const data = await SaleModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$saleDate' } },
          count: { $sum: 1 },
          subtotal: { $sum: '$subtotal' },
          tax: { $sum: '$taxTotal' },
          total: { $sum: '$total' },
          paid: { $sum: '$paid' },
          due: { $sum: '$due' },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const totalAgg = await SaleModel.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$total' }, due: { $sum: '$due' }, count: { $sum: 1 } } }]);
    ok(res, {
      rows: data.map((d) => ({
        date: d._id,
        count: d.count,
        subtotal: toRupees(d.subtotal),
        tax: toRupees(d.tax),
        total: toRupees(d.total),
        paid: toRupees(d.paid),
        due: toRupees(d.due),
      })),
      totals: { total: toRupees(totalAgg[0]?.total ?? 0), due: toRupees(totalAgg[0]?.due ?? 0), count: totalAgg[0]?.count ?? 0 },
    });
  }),
);

router.get(
  '/purchases',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { from, to } = dateRange(req);
    const match: any = { firmId: req.firmId!, isDeleted: false, purchaseDate: { $gte: from, $lte: to } };
    if (req.query.vendorId) match.vendorId = req.query.vendorId;
    // Cancelled documents are excluded unless a status is asked for explicitly.
    match.status = req.query.status ? req.query.status : { $ne: 'Cancelled' };
    const data = await PurchaseModel.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$purchaseDate' } },
          count: { $sum: 1 },
          subtotal: { $sum: '$subtotal' },
          tax: { $sum: '$taxTotal' },
          total: { $sum: '$total' },
          paid: { $sum: '$paid' },
          due: { $sum: '$due' },
        },
      },
      { $sort: { _id: 1 } },
    ]);
    const totalAgg = await PurchaseModel.aggregate([{ $match: match }, { $group: { _id: null, total: { $sum: '$total' }, due: { $sum: '$due' }, count: { $sum: 1 } } }]);
    ok(res, {
      rows: data.map((d) => ({
        date: d._id,
        count: d.count,
        subtotal: toRupees(d.subtotal),
        tax: toRupees(d.tax),
        total: toRupees(d.total),
        paid: toRupees(d.paid),
        due: toRupees(d.due),
      })),
      totals: { total: toRupees(totalAgg[0]?.total ?? 0), due: toRupees(totalAgg[0]?.due ?? 0), count: totalAgg[0]?.count ?? 0 },
    });
  }),
);

router.get(
  '/expenses',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { from, to } = dateRange(req);
    const match: any = { firmId: req.firmId!, isDeleted: false, status: 'active', expenseDate: { $gte: from, $lte: to } };
    if (req.query.type) match.type = req.query.type;
    const data = await ExpenseModel.aggregate([
      { $match: match },
      { $group: { _id: '$type', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]);
    ok(res, data.map((d) => ({ type: d._id, total: toRupees(d.total), count: d.count })));
  }),
);

router.get(
  '/inventory',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const products = await ProductModel.find({ firmId: req.firmId!, isDeleted: false }).select('name code quantity minStock unit buyingPrice sellingPrice status');
    ok(res, products.map((p) => ({
      id: String(p._id),
      name: p.name,
      code: p.code,
      quantity: p.quantity,
      minStock: p.minStock,
      unit: p.unit,
      buyingPrice: toRupees(p.buyingPrice),
      sellingPrice: toRupees(p.sellingPrice),
      status: p.status,
      lowStock: p.quantity <= p.minStock,
    })));
  }),
);

router.get(
  '/customers',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const customers = await CustomerModel.find({ firmId: req.firmId!, isDeleted: false });
    ok(res, customers.map((c) => ({
      id: String(c._id),
      name: c.name,
      code: c.code,
      city: c.city,
      currentBalance: toRupees(c.currentBalance),
      creditLimit: toRupees(c.creditLimit),
      status: c.status,
    })));
  }),
);

router.get(
  '/profit-loss',
  requireModulePermission('Reports', 'view'),
  asyncHandler(async (req: Request, res: Response) => {
    const { from, to } = dateRange(req);
    const saleAgg = await SaleModel.aggregate([{ $match: { firmId: req.firmId!, isDeleted: false, status: { $ne: 'Cancelled' }, saleDate: { $gte: from, $lte: to } } }, { $group: { _id: null, total: { $sum: '$total' } } }]);
    const purchaseAgg = await PurchaseModel.aggregate([{ $match: { firmId: req.firmId!, isDeleted: false, status: { $ne: 'Cancelled' }, purchaseDate: { $gte: from, $lte: to } } }, { $group: { _id: null, total: { $sum: '$total' } } }]);
    const expenseAgg = await ExpenseModel.aggregate([{ $match: { firmId: req.firmId!, isDeleted: false, status: 'active', expenseDate: { $gte: from, $lte: to } } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
    const revenue = saleAgg[0]?.total ?? 0;
    const cogs = purchaseAgg[0]?.total ?? 0;
    const expenses = expenseAgg[0]?.total ?? 0;
    ok(res, {
      period: { from: from.toISOString(), to: to.toISOString() },
      revenue: toRupees(revenue),
      cogs: toRupees(cogs),
      grossProfit: toRupees(revenue - cogs),
      expenses: toRupees(expenses),
      netProfit: toRupees(revenue - cogs - expenses),
    });
  }),
);

export const reportsRouter: Router = router;
