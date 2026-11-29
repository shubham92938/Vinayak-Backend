import { Router, Request, Response } from 'express';
import { asyncHandler } from '../../middleware/async-handler.js';
import { requireExport } from '../../middleware/permission.middleware.js';
import { toRupees } from '../../common/money/index.js';
import { csvResponse, toCsv } from '../../common/utils/csv.js';
import { SaleModel } from '../sales/sale.model.js';
import { PurchaseModel } from '../purchases/purchase.model.js';
import { ProductModel } from '../products/product.model.js';
import { CustomerModel } from '../customers/customer.model.js';
import { TransactionModel } from '../transactions/transaction.model.js';

const router = Router({ mergeParams: true });

router.get(
  '/exports/sales.csv',
  requireExport('Reports'),
  asyncHandler(async (req: Request, res: Response) => {
    const from = req.query.fromDate ? new Date(req.query.fromDate as string) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.toDate ? new Date(req.query.toDate as string) : new Date();
    to.setHours(23, 59, 59, 999);
    const sales = await SaleModel.find({ firmId: req.firmId!, isDeleted: false, saleDate: { $gte: from, $lte: to } }).sort({ saleDate: -1 });
    const headers = ['number', 'date', 'customerId', 'type', 'status', 'subtotal', 'tax', 'total', 'paid', 'due'];
    const rows = sales.map((s) => [s.number, (s.saleDate as Date).toISOString().slice(0, 10), s.customerId, s.type, s.status, toRupees(s.subtotal), toRupees(s.taxTotal), toRupees(s.total), toRupees(s.paid), toRupees(s.due)]);
    csvResponse(res, 'sales.csv', toCsv(headers, rows));
  }),
);

router.get(
  '/exports/purchases.csv',
  requireExport('Reports'),
  asyncHandler(async (req: Request, res: Response) => {
    const from = req.query.fromDate ? new Date(req.query.fromDate as string) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.toDate ? new Date(req.query.toDate as string) : new Date();
    to.setHours(23, 59, 59, 999);
    const purchases = await PurchaseModel.find({ firmId: req.firmId!, isDeleted: false, purchaseDate: { $gte: from, $lte: to } }).sort({ purchaseDate: -1 });
    const headers = ['number', 'date', 'vendorId', 'vendorInvoice', 'status', 'subtotal', 'tax', 'total', 'paid', 'due'];
    const rows = purchases.map((p) => [p.number, (p.purchaseDate as Date).toISOString().slice(0, 10), p.vendorId, p.vendorInvoiceNumber, p.status, toRupees(p.subtotal), toRupees(p.taxTotal), toRupees(p.total), toRupees(p.paid), toRupees(p.due)]);
    csvResponse(res, 'purchases.csv', toCsv(headers, rows));
  }),
);

router.get(
  '/exports/products.csv',
  requireExport('Reports'),
  asyncHandler(async (req: Request, res: Response) => {
    const products = await ProductModel.find({ firmId: req.firmId!, isDeleted: false }).sort({ name: 1 });
    const headers = ['code', 'name', 'categoryId', 'unit', 'quantity', 'minStock', 'buyingPrice', 'sellingPrice', 'mrp', 'status'];
    const rows = products.map((p) => [p.code, p.name, p.categoryId ?? '', p.unit, p.quantity, p.minStock, toRupees(p.buyingPrice), toRupees(p.sellingPrice), toRupees(p.mrp), p.status]);
    csvResponse(res, 'products.csv', toCsv(headers, rows));
  }),
);

router.get(
  '/exports/customers.csv',
  requireExport('Reports'),
  asyncHandler(async (req: Request, res: Response) => {
    const customers = await CustomerModel.find({ firmId: req.firmId!, isDeleted: false }).sort({ name: 1 });
    const headers = ['code', 'name', 'phone', 'email', 'city', 'currentBalance', 'creditLimit', 'status'];
    const rows = customers.map((c) => [c.code, c.name, c.phone, c.email, c.city, toRupees(c.currentBalance), toRupees(c.creditLimit), c.status]);
    csvResponse(res, 'customers.csv', toCsv(headers, rows));
  }),
);

router.get(
  '/exports/transactions.csv',
  requireExport('Reports'),
  asyncHandler(async (req: Request, res: Response) => {
    const from = req.query.fromDate ? new Date(req.query.fromDate as string) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.toDate ? new Date(req.query.toDate as string) : new Date();
    to.setHours(23, 59, 59, 999);
    const txns = await TransactionModel.find({ firmId: req.firmId!, isDeleted: false, date: { $gte: from, $lte: to } }).sort({ date: -1 });
    const headers = ['number', 'date', 'type', 'debit', 'credit', 'balance', 'description'];
    const rows = txns.map((t) => [t.transactionNumber, (t.date as Date).toISOString().slice(0, 10), t.type, toRupees(t.debit), toRupees(t.credit), toRupees(t.balance), t.description]);
    csvResponse(res, 'transactions.csv', toCsv(headers, rows));
  }),
);

export const exportsRouter: Router = router;
