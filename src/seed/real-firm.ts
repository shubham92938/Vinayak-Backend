/**
 * Real-firm importer: wipes every firm (and all firm data, users, tokens,
 * counters, uploads) and loads Shree Vinayak Agency from `real-firm-data.ts`.
 *
 * Money is stored in integer paise. Historical sales/purchases are imported
 * header-only (no line items, no stock movement); current stock comes from the
 * Inventory report and is recorded as an "Opening stock" movement per product
 * so the stock ledger explains every quantity.
 */
import { Model } from 'mongoose';
import { toPaise } from '../common/money/index.js';
import { getFinancialYear } from '../common/utils/financial-year.js';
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
import { ExpenseModel } from '../modules/finance/models.js';
import { TransactionModel } from '../modules/transactions/transaction.model.js';
import { StockMovementModel } from '../modules/inventory/inventory.model.js';
import { PriceListModel } from '../modules/price-lists/price-list.model.js';
import { NumberCounterModel } from '../common/services/numbering.js';
import { clearDatabase, countAll, verifySeed, ALL_MODELS } from './run-seed.js';
import {
  REAL_FIRM,
  REAL_DATA_AS_OF,
  REAL_CATEGORIES,
  REAL_PRODUCTS,
  REAL_CUSTOMERS,
  REAL_VENDORS,
  REAL_SALES,
  REAL_PURCHASES,
  REAL_EXPENSES,
  REAL_BALANCES,
} from './real-firm-data.js';

export interface RealFirmAdmin {
  email: string;
  password: string;
  name?: string;
  role?: Role;
}

const pad = (n: number, w = 3) => String(n).padStart(w, '0');
/** Business dates are recorded at 11:00 IST so they never cross a day boundary. */
const istDate = (ymd: string) => new Date(`${ymd}T11:00:00+05:30`);
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const IMPORT_NOTE = 'Imported from previous software (export dated 03-12-2026); line items not available.';

/** Build every document for the real firm. Pure — no database access. */
export function buildRealFirmData(admin: { id: string; email: string; name: string; passwordHash: string; role: Role }) {
  const firmId = REAL_FIRM._id;
  const owner = admin.id;
  const audit = { firmId, createdBy: owner, updatedBy: owner, isDeleted: false, deletedAt: null };
  const asOf = istDate(REAL_DATA_AS_OF);
  const importedAt = asOf;

  const firm = {
    ...REAL_FIRM,
    status: 'active',
    logo: null,
    financialYear: getFinancialYear(asOf),
    settings: { currency: 'INR', timezone: 'Asia/Kolkata', invoiceFooter: 'Thank you for your business!' },
    numberingSettings: { sale: 'INV', purchase: 'PUR', salesOrder: 'SO', purchaseOrder: 'PO', quotation: 'QUO' },
    createdBy: owner,
    updatedBy: owner,
    isDeleted: false,
    deletedAt: null,
    createdAt: importedAt,
    updatedAt: importedAt,
  };

  const user = {
    _id: admin.id,
    name: admin.name,
    email: admin.email.toLowerCase(),
    passwordHash: admin.passwordHash,
    role: admin.role,
    firmId,
    firmAccessIds: [firmId],
    status: 'active',
    permissions: defaultPermissionsForRole(admin.role),
    firmPermissions: {},
    dataPermissions: {},
    avatar: null,
    emailVerified: true,
    createdBy: 'system',
    updatedBy: 'system',
    isDeleted: false,
    deletedAt: null,
    createdAt: importedAt,
    updatedAt: importedAt,
  };

  // ---- Categories ----
  const categories = REAL_CATEGORIES.map(([name, code], i) => ({
    _id: `sva-cat-${slugify(code)}`,
    ...audit,
    name,
    code,
    description: '',
    status: 'active',
    createdAt: new Date(importedAt.getTime() + i),
    updatedAt: importedAt,
  }));
  const categoryByName = new Map(categories.map((c) => [c.name, c]));

  // ---- Products + opening-stock movements ----
  const products = REAL_PRODUCTS.map((p, i) => {
    const category = categoryByName.get(p.category);
    if (!category) throw new Error(`Unknown category "${p.category}" for product ${p.name}`);
    return {
      _id: `sva-prod-${pad(i + 1)}`,
      ...audit,
      name: p.name,
      code: `SVA-P${pad(i + 1)}`,
      categoryId: category._id,
      unit: p.unit,
      quantity: p.quantity,
      minStock: 0,
      buyingPrice: toPaise(p.buyingPrice),
      sellingPrice: toPaise(p.sellingPrice),
      mrp: toPaise(p.sellingPrice),
      status: 'active',
      stockTracking: true,
      image: null,
      description: '',
      notes: '',
      createdAt: new Date(importedAt.getTime() + i),
      updatedAt: importedAt,
    };
  });
  const stockMovements = products
    .filter((p) => p.quantity > 0)
    .map((p, i) => ({
      _id: `sva-mov-${pad(i + 1)}`,
      ...audit,
      productId: p._id,
      type: 'stock_in',
      quantity: p.quantity,
      beforeQuantity: 0,
      afterQuantity: p.quantity,
      referenceType: 'opening_stock',
      referenceId: null,
      sourceLocation: null,
      destinationLocation: 'Main Godown',
      notes: 'Opening stock (Inventory report 03-12-2026)',
      performedBy: owner,
      movementDate: asOf,
      createdAt: asOf,
      updatedAt: asOf,
    }));

  // ---- Price list: the PriceList export (equal to selling prices) ----
  const priceLists = [
    {
      _id: 'sva-pl-standard',
      ...audit,
      name: 'Standard Price List',
      status: 'active',
      effectiveFrom: asOf,
      effectiveTo: null,
      items: products.map((p) => ({ productId: p._id, price: p.sellingPrice, discount: 0, tax: 0 })),
      createdAt: asOf,
      updatedAt: asOf,
    },
  ];

  // ---- Accounts ----
  const cashAcc = {
    _id: 'sva-acc-cash',
    ...audit,
    name: 'Cash in Hand',
    type: 'Cash',
    openingBalance: 0,
    currentBalance: toPaise(REAL_BALANCES.cash),
    status: 'active',
    accountNumber: '',
    bankName: '',
    notes: '',
    createdAt: importedAt,
    updatedAt: importedAt,
  };
  const onlineAcc = {
    ...cashAcc,
    _id: 'sva-acc-online',
    name: 'Online (Bank / UPI)',
    type: 'Bank',
    currentBalance: toPaise(REAL_BALANCES.online),
    createdAt: new Date(importedAt.getTime() + 1),
  };
  const accounts = [cashAcc, onlineAcc];
  const accountForMode = (mode: string) => (mode.toLowerCase() === 'cash' ? cashAcc : onlineAcc);

  // ---- Customers / vendors ----
  const customers = REAL_CUSTOMERS.map((c, i) => ({
    _id: `sva-cust-${pad(i + 1)}`,
    ...audit,
    code: `SVA-C${pad(i + 1)}`,
    name: c.name,
    customerType: c.customerType,
    type: 'customer',
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    city: '',
    state: 'Madhya Pradesh',
    pincode: '',
    gstin: '',
    openingBalance: 0,
    currentBalance: 0,
    creditLimit: 0,
    status: 'active',
    notes: c.notes ?? '',
    createdAt: new Date(importedAt.getTime() + i),
    updatedAt: importedAt,
  }));
  const customerByName = new Map(customers.map((c) => [c.name, c]));

  const vendors = REAL_VENDORS.map((name, i) => ({
    _id: `sva-vend-${pad(i + 1)}`,
    ...audit,
    code: `SVA-V${pad(i + 1)}`,
    name,
    contactPerson: '',
    phone: '',
    email: '',
    address: '',
    gstin: '',
    openingBalance: 0,
    currentBalance: 0,
    status: 'active',
    notes: '',
    createdAt: new Date(importedAt.getTime() + i),
    updatedAt: importedAt,
  }));
  const vendorByName = new Map(vendors.map((v) => [v.name, v]));

  // ---- Transactions (account balance = opening + Σ account transactions) ----
  const transactions: any[] = [];
  const pushTxn = (t: any) => {
    transactions.push({
      _id: `sva-txn-${pad(transactions.length + 1, 4)}`,
      ...audit,
      transactionNumber: t.transactionNumber,
      type: t.type,
      date: t.date,
      amount: t.amount,
      debit: t.amount < 0 ? -t.amount : 0,
      credit: t.amount > 0 ? t.amount : 0,
      balance: 0, // filled in chronologically below
      accountId: t.accountId ?? null,
      customerId: t.customerId ?? null,
      vendorId: t.vendorId ?? null,
      productId: null,
      referenceType: t.referenceType ?? null,
      referenceId: t.referenceId ?? null,
      description: t.description,
      createdAt: t.date,
      updatedAt: t.date,
    });
  };

  // ---- Sales (header only) ----
  const sales = REAL_SALES.map((s, i) => {
    const customer = customerByName.get(s.customer);
    if (!customer) throw new Error(`Unknown customer "${s.customer}" on ${s.number}`);
    const total = toPaise(s.total);
    const paid = Math.min(total, toPaise(s.paid));
    const due = total - paid;
    const date = istDate(s.date);
    const id = `sva-sale-${pad(i + 1)}`;
    customer.currentBalance += due;
    pushTxn({ transactionNumber: s.number, type: 'sale', date, amount: total, customerId: customer._id, referenceType: 'sale', referenceId: id, description: `Sale ${s.number} (${s.documentNumber}) to ${customer.name}` });
    if (paid > 0) {
      const acc = accountForMode(s.paymentMode);
      pushTxn({ transactionNumber: s.number, type: 'sale_advance', date, amount: paid, accountId: acc._id, customerId: customer._id, referenceType: 'sale', referenceId: id, description: `Advance for ${s.number}` });
    }
    return {
      _id: id,
      ...audit,
      number: s.number,
      documentNumber: s.documentNumber,
      type: s.documentNumber.startsWith('CHL') ? 'Challan' : 'Invoice',
      customerId: customer._id,
      customerSnapshot: { id: customer._id, name: customer.name, code: customer.code, phone: '', email: '', gstin: '' },
      items: [],
      subtotal: total,
      discount: 0,
      taxTotal: 0,
      grossTotal: total,
      farmerType: null,
      subsidyRate: 0,
      subsidyAmount: 0,
      total,
      advance: paid,
      paid,
      due,
      paymentMode: s.paymentMode,
      buyerType: 'Customer',
      saleType: customer.customerType,
      status: due === 0 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending',
      notes: s.documentNumber === 'return' ? `${IMPORT_NOTE} Marked "return" in the source system.` : IMPORT_NOTE,
      saleDate: date,
      createdAt: date,
      updatedAt: date,
    };
  });

  // ---- Purchases (header only) ----
  const purchases = REAL_PURCHASES.map((p, i) => {
    const vendor = vendorByName.get(p.vendor);
    if (!vendor) throw new Error(`Unknown vendor "${p.vendor}" on ${p.number}`);
    const total = toPaise(p.total);
    const paid = Math.min(total, toPaise(p.paid));
    const due = total - paid;
    const date = istDate(p.date);
    const id = `sva-pur-${pad(i + 1)}`;
    vendor.currentBalance += due;
    pushTxn({ transactionNumber: p.number, type: 'purchase', date, amount: total, vendorId: vendor._id, referenceType: 'purchase', referenceId: id, description: `Purchase ${p.number}${p.vendorInvoiceNumber ? ` (bill ${p.vendorInvoiceNumber})` : ''} from ${vendor.name}` });
    return {
      _id: id,
      ...audit,
      number: p.number,
      vendorId: vendor._id,
      vendorSnapshot: { id: vendor._id, name: vendor.name, code: vendor.code, phone: '' },
      vendorInvoiceNumber: p.vendorInvoiceNumber,
      items: [],
      subtotal: total,
      discount: 0,
      taxTotal: 0,
      total,
      advance: paid,
      paid,
      due,
      paymentMode: p.paymentMode,
      status: due === 0 ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending',
      purchaseDate: date,
      notes: `${IMPORT_NOTE} Source status: ${p.sourceStatus}.`,
      createdAt: date,
      updatedAt: date,
    };
  });

  // ---- Expenses ----
  const expenseCountByFy: Record<string, number> = {};
  const expenses = REAL_EXPENSES.map((e, i) => {
    const date = istDate(e.date);
    const fy = getFinancialYear(date);
    expenseCountByFy[fy] = (expenseCountByFy[fy] ?? 0) + 1;
    const number = `EXP/${fy}/${pad(expenseCountByFy[fy], 5)}`;
    const id = `sva-exp-${pad(i + 1)}`;
    const amount = toPaise(e.amount);
    pushTxn({ transactionNumber: number, type: 'expense', date, amount: -amount, accountId: cashAcc._id, referenceType: 'expense', referenceId: id, description: `${e.type}: ${e.description}` });
    return {
      _id: id,
      ...audit,
      number,
      type: e.type,
      category: e.category,
      description: e.description,
      amount,
      mode: e.mode,
      accountId: cashAcc._id,
      status: 'active',
      expenseDate: date,
      notes: '',
      createdAt: date,
      updatedAt: date,
    };
  });

  // Back-calculate opening balances so opening + Σ transactions = reported balance,
  // then fill running balances chronologically.
  transactions.sort((a, b) => a.date.getTime() - b.date.getTime() || a._id.localeCompare(b._id));
  for (const acc of accounts) {
    const sum = transactions.filter((t) => t.accountId === acc._id).reduce((s, t) => s + t.amount, 0);
    acc.openingBalance = acc.currentBalance - sum;
  }
  const running: Record<string, number> = Object.fromEntries(accounts.map((a) => [a._id, a.openingBalance]));
  const custRunning: Record<string, number> = {};
  const vendRunning: Record<string, number> = {};
  for (const t of transactions) {
    if (t.accountId) {
      running[t.accountId] += t.amount;
      t.balance = running[t.accountId];
    } else if (t.customerId) {
      custRunning[t.customerId] = (custRunning[t.customerId] ?? 0) + t.amount;
      t.balance = custRunning[t.customerId];
    } else if (t.vendorId) {
      vendRunning[t.vendorId] = (vendRunning[t.vendorId] ?? 0) + t.amount;
      t.balance = vendRunning[t.vendorId];
    }
  }

  // Counters: imported documents keep their source numbers (ORD-/PRS-), which
  // never collide with new INV/PUR numbers. Expenses reuse the EXP series.
  const counters = Object.entries(expenseCountByFy).map(([financialYear, sequence]) => ({ firmId, type: 'expense', financialYear, sequence }));

  return { firm, user, categories, products, stockMovements, priceLists, accounts, customers, vendors, sales, purchases, expenses, transactions, counters };
}

export type RealFirmData = ReturnType<typeof buildRealFirmData>;

export interface RealImportSummary {
  counts: Record<string, number>;
  violations: string[];
  totals: { receivable: number; payable: number; cash: number; online: number; stockUnits: number };
}

/** Wipe ALL firms and data, then import the real firm. Destructive. */
export async function importRealFirm(admin: RealFirmAdmin, log: (m: string) => void = () => undefined): Promise<RealImportSummary> {
  if (!admin.email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(admin.email)) throw new Error('A valid admin email is required');
  if (!admin.password || admin.password.length < 6) throw new Error('Admin password must be at least 6 characters');

  log('Removing all existing firms, users and data…');
  await clearDatabase();
  await Promise.all(ALL_MODELS.map((m) => m.createIndexes().catch(() => undefined)));

  const passwordHash = await hashPassword(admin.password);
  const name = admin.name?.trim() || admin.email.split('@')[0];
  const data = buildRealFirmData({ id: 'user-sva-admin', email: admin.email, name, passwordHash, role: admin.role ?? 'firm_admin' });

  const plan: [Model<any>, any[], string][] = [
    [FirmModel, [data.firm], 'firm'],
    [UserModel, [data.user], 'user'],
    [CategoryModel, data.categories, 'categories'],
    [ProductModel, data.products, 'products'],
    [StockMovementModel, data.stockMovements, 'opening-stock movements'],
    [PriceListModel, data.priceLists, 'price list'],
    [AccountModel, data.accounts, 'accounts'],
    [CustomerModel, data.customers, 'customers'],
    [VendorModel, data.vendors, 'vendors'],
    [SaleModel, data.sales, 'sales (historical)'],
    [PurchaseModel, data.purchases, 'purchases (historical)'],
    [ExpenseModel, data.expenses, 'expenses'],
    [TransactionModel, data.transactions, 'transactions'],
  ];
  for (const [model, docs, label] of plan) {
    await model.insertMany(docs, { ordered: true, timestamps: false } as any);
    log(`  ✓ ${String(docs.length).padStart(3)} ${label}`);
  }
  for (const c of data.counters) {
    await NumberCounterModel.updateOne({ firmId: c.firmId, type: c.type, financialYear: c.financialYear }, { $set: { sequence: c.sequence } }, { upsert: true });
  }

  const sum = (rows: { currentBalance: number }[]) => rows.reduce((s, r) => s + r.currentBalance, 0) / 100;
  return {
    counts: await countAll(),
    violations: await verifySeed(),
    totals: {
      receivable: sum(data.customers),
      payable: sum(data.vendors),
      cash: data.accounts[0].currentBalance / 100,
      online: data.accounts[1].currentBalance / 100,
      stockUnits: data.products.reduce((s, p) => s + p.quantity, 0),
    },
  };
}
