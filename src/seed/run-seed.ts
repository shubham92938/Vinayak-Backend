/**
 * Seed runner: inserts the deterministic demo dataset and verifies that no
 * document references a record belonging to another firm.
 */
import { Model } from 'mongoose';
import { buildDemoData, DemoData } from './demo-data.js';
import { hashPassword } from '../modules/auth/services/password.service.js';
import { defaultPermissionsForRole, Role } from '../common/permissions/index.js';
import { FirmModel } from '../modules/firms/firm.model.js';
import { UserModel } from '../modules/users/user.model.js';
import { CategoryModel } from '../modules/categories/categories.model.js';
import { ProductModel } from '../modules/products/product.model.js';
import { CustomerModel } from '../modules/customers/customer.model.js';
import { VendorModel } from '../modules/vendors/vendor.model.js';
import { AccountModel } from '../modules/accounts/account.model.js';
import { SaleModel } from '../modules/sales/sale.model.js';
import { PurchaseModel } from '../modules/purchases/purchase.model.js';
import { PurchaseOrderModel } from '../modules/purchase-orders/purchase-order.model.js';
import { SalesOrderModel } from '../modules/sales-orders/sales-order.model.js';
import { QuotationModel } from '../modules/quotations/quotation.model.js';
import { PaymentInModel, PaymentOutModel, ExpenseModel, FundTransferModel } from '../modules/finance/models.js';
import { TransactionModel } from '../modules/transactions/transaction.model.js';
import { StockMovementModel } from '../modules/inventory/inventory.model.js';
import { NotificationModel } from '../modules/notifications/notification.model.js';
import { PriceListModel } from '../modules/price-lists/price-list.model.js';
import { AuditLogModel } from '../modules/audit/audit.model.js';
import { RefreshTokenModel } from '../modules/auth/refresh-token.model.js';
import { NumberCounterModel } from '../common/services/numbering.js';
import { IdempotencyModel } from '../middleware/idempotency.middleware.js';
import { clearGridFS } from '../modules/uploads/gridfs-storage.js';

export const ALL_MODELS: Model<any>[] = [
  FirmModel, UserModel, CategoryModel, ProductModel, CustomerModel, VendorModel, AccountModel,
  SaleModel, PurchaseModel, PurchaseOrderModel, SalesOrderModel, QuotationModel,
  PaymentInModel, PaymentOutModel, ExpenseModel, FundTransferModel, TransactionModel,
  StockMovementModel, NotificationModel, PriceListModel, AuditLogModel, RefreshTokenModel, NumberCounterModel,
  IdempotencyModel,
];

export interface SeedOptions {
  /** Drop all ERP collections before seeding. */
  reset?: boolean;
  password?: string;
  /** bcrypt cost; lower in tests for speed. */
  log?: (msg: string) => void;
}

export interface SeedSummary {
  counts: Record<string, number>;
  violations: string[];
}

export async function clearDatabase(): Promise<void> {
  for (const m of ALL_MODELS) await m.deleteMany({});
  // Records referencing stored files are gone, so drop GridFS files too.
  await clearGridFS();
}

export async function seedDatabase(opts: SeedOptions = {}): Promise<SeedSummary> {
  const log = opts.log ?? (() => undefined);
  const data = buildDemoData();

  if (opts.reset) {
    log('Resetting collections…');
    await clearDatabase();
  } else {
    const existing = await FirmModel.countDocuments({ _id: { $in: data.firms.map((f) => f._id) } });
    if (existing > 0) {
      log('Demo firms already exist — run `npm run seed:reset` to recreate. Verifying only.');
      return { counts: await countAll(), violations: await verifySeed() };
    }
  }

  await Promise.all(ALL_MODELS.map((m) => m.createIndexes().catch(() => undefined)));

  const passwordHash = await hashPassword(opts.password ?? 'demo123');
  const users = data.users.map((u: any) => ({
    ...u,
    passwordHash,
    status: 'active',
    permissions: defaultPermissionsForRole(u.role as Role),
    firmPermissions: {},
    dataPermissions: {},
    avatar: null,
    emailVerified: true,
    createdBy: 'system',
    updatedBy: 'system',
    isDeleted: false,
    deletedAt: null,
  }));

  const plan: [Model<any>, any[], string][] = [
    [FirmModel, data.firms, 'firms'],
    [UserModel, users, 'users'],
    [CategoryModel, data.categories, 'categories'],
    [ProductModel, data.products, 'products'],
    [CustomerModel, data.customers, 'customers'],
    [VendorModel, data.vendors, 'vendors'],
    [AccountModel, data.accounts, 'accounts'],
    [SaleModel, data.sales, 'sales'],
    [PurchaseModel, data.purchases, 'purchases'],
    [PurchaseOrderModel, data.purchaseOrders, 'purchase orders'],
    [SalesOrderModel, data.salesOrders, 'sales orders'],
    [QuotationModel, data.quotations, 'quotations'],
    [PaymentInModel, data.paymentsIn, 'payments in'],
    [PaymentOutModel, data.paymentsOut, 'payments out'],
    [ExpenseModel, data.expenses, 'expenses'],
    [TransactionModel, data.transactions, 'transactions'],
    [StockMovementModel, data.stockMovements, 'stock movements'],
    [NotificationModel, data.notifications, 'notifications'],
    [PriceListModel, data.priceLists, 'price lists'],
  ];
  for (const [model, docs, label] of plan) {
    // timestamps:false preserves the deterministic createdAt/updatedAt values.
    await model.insertMany(docs, { ordered: true, timestamps: false } as any);
    log(`  ✓ ${String(docs.length).padStart(3)} ${label}`);
  }
  for (const c of data.counters) {
    await NumberCounterModel.updateOne(
      { firmId: c.firmId, type: c.type, financialYear: c.financialYear },
      { $set: { sequence: c.sequence } },
      { upsert: true },
    );
  }

  const violations = await verifySeed(data);
  return { counts: await countAll(), violations };
}

export async function countAll(): Promise<Record<string, number>> {
  const entries = await Promise.all(
    ALL_MODELS.map(async (m) => [m.modelName, await m.countDocuments({})] as const),
  );
  return Object.fromEntries(entries);
}

/**
 * Detect cross-firm references: every foreign key on a firm-owned document
 * must resolve to a document with the same firmId.
 */
export async function verifySeed(_data?: DemoData): Promise<string[]> {
  const violations: string[] = [];
  const firmOf = new Map<string, string>();
  const index = async (m: Model<any>) => {
    const docs = await m.find({}, { _id: 1, firmId: 1 }).lean();
    for (const d of docs) firmOf.set(`${m.modelName}:${d._id}`, d.firmId);
  };
  await Promise.all([CategoryModel, ProductModel, CustomerModel, VendorModel, AccountModel, SaleModel, PurchaseModel, QuotationModel, ExpenseModel].map(index));
  const firmIds = new Set((await FirmModel.find({}, { _id: 1 }).lean()).map((f: any) => String(f._id)));

  const check = (where: string, firmId: string, model: string, id: string | null | undefined) => {
    if (!id) return;
    const owner = firmOf.get(`${model}:${id}`);
    if (owner === undefined) violations.push(`${where}: ${model} ${id} does not exist`);
    else if (owner !== firmId) violations.push(`${where}: ${model} ${id} belongs to ${owner}, not ${firmId}`);
  };

  const scan = async (m: Model<any>, refs: [string, string][], itemModel = false) => {
    const docs = await m.find({}).lean();
    for (const d of docs as any[]) {
      const where = `${m.modelName} ${d._id}`;
      if (!firmIds.has(d.firmId)) violations.push(`${where}: unknown firmId ${d.firmId}`);
      for (const [field, model] of refs) check(where, d.firmId, model, d[field]);
      if (itemModel) for (const it of d.items ?? []) check(where, d.firmId, 'Product', it.productId);
    }
  };

  await scan(ProductModel, [['categoryId', 'Category']]);
  await scan(CustomerModel, []);
  await scan(VendorModel, []);
  await scan(AccountModel, []);
  await scan(CategoryModel, []);
  await scan(SaleModel, [['customerId', 'Customer']], true);
  await scan(PurchaseModel, [['vendorId', 'Vendor']], true);
  await scan(SalesOrderModel, [['customerId', 'Customer']], true);
  await scan(PurchaseOrderModel, [['vendorId', 'Vendor']], true);
  await scan(QuotationModel, [['customerId', 'Customer']], true);
  await scan(PriceListModel, [], true);
  await scan(PaymentInModel, [['customerId', 'Customer'], ['accountId', 'Account'], ['invoiceId', 'Sale']]);
  await scan(PaymentOutModel, [['vendorId', 'Vendor'], ['accountId', 'Account'], ['purchaseId', 'Purchase'], ['expenseId', 'Expense']]);
  await scan(ExpenseModel, [['accountId', 'Account']]);
  await scan(FundTransferModel, [['fromAccountId', 'Account'], ['toAccountId', 'Account']]);
  await scan(TransactionModel, [['accountId', 'Account'], ['customerId', 'Customer'], ['vendorId', 'Vendor'], ['productId', 'Product']]);
  await scan(StockMovementModel, [['productId', 'Product']]);
  await scan(NotificationModel, []);

  // Financial consistency: account balance = opening + Σ transactions on account.
  const accounts = await AccountModel.find({}).lean();
  for (const a of accounts as any[]) {
    const agg = await TransactionModel.aggregate([
      { $match: { firmId: a.firmId, accountId: a._id, isDeleted: false } },
      { $group: { _id: null, sum: { $sum: '$amount' } } },
    ]);
    const expected = a.openingBalance + (agg[0]?.sum ?? 0);
    if (expected !== a.currentBalance) violations.push(`Account ${a._id}: balance ${a.currentBalance} != expected ${expected}`);
  }
  return violations;
}
