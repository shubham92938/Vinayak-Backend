/**
 * Deterministic demo dataset for Vinayak ERP (development only).
 *
 * `buildDemoData()` is a pure function: given the same inputs it always
 * returns identical documents (fixed ids, fixed dates, fixed amounts), so
 * `npm run seed` is reproducible. All money values are integer paise and
 * every document is firm-local (all references point to the same firm).
 *
 * Target counts (across 3 firms):
 *   12 categories, 21 products, 9 customers, 9 vendors, 9 accounts,
 *   9 sales, 6 purchases, 6 purchase orders, 6 sales orders,
 *   6 quotations, 6 expenses, 33 transactions, 9 stock movements,
 *   9 notifications.
 */
import { computeLineTotalPaise, computeDocumentTotalsPaise, toPaise } from '../common/money/index.js';
import { getFinancialYear } from '../common/utils/financial-year.js';

export const DEMO_PASSWORD_DEFAULT = 'demo123';

export const DEMO_FIRMS = [
  {
    _id: 'shree-vinayak-agency',
    code: 'SVA',
    name: 'Shree Vinayak Agency',
    legalName: 'Shree Vinayak Agency',
    entity: 'Proprietorship',
    businessType: 'Agricultural Inputs Distributor',
    address: '12, Freeganj Main Road',
    city: 'Ujjain',
    state: 'Madhya Pradesh',
    pincode: '456010',
    gstin: '23AAAPV1234A1Z5',
    phone: '+91 9826000001',
    email: 'accounts@shreevinayak.example',
  },
  {
    _id: 'indore-agro-supplies',
    code: 'IAS',
    name: 'Indore Agro Supplies',
    legalName: 'Indore Agro Supplies Pvt. Ltd.',
    entity: 'Private Limited',
    businessType: 'Seeds & Fertilizers',
    address: '45, Siyaganj',
    city: 'Indore',
    state: 'Madhya Pradesh',
    pincode: '452007',
    gstin: '23AABCI5678B1Z2',
    phone: '+91 9826000002',
    email: 'accounts@indoreagro.example',
  },
  {
    _id: 'malwa-irrigation-traders',
    code: 'MIT',
    name: 'Malwa Irrigation Traders',
    legalName: 'Malwa Irrigation Traders LLP',
    entity: 'LLP',
    businessType: 'Irrigation Equipment',
    address: '7, AB Road',
    city: 'Dewas',
    state: 'Madhya Pradesh',
    pincode: '455001',
    gstin: '23AAKFM9012C1Z8',
    phone: '+91 9826000003',
    email: 'accounts@malwairrigation.example',
  },
] as const;

export const DEMO_USERS = [
  {
    _id: 'user-01',
    name: 'Vinayak Super Admin',
    email: 'admin@vinayak.dev',
    role: 'super_admin',
    firmId: null as string | null,
    firmAccessIds: ['*'],
  },
  {
    _id: 'user-02',
    name: 'Indore Firm Admin',
    email: 'ias.admin@vinayak.dev',
    role: 'firm_admin',
    firmId: 'indore-agro-supplies',
    firmAccessIds: ['indore-agro-supplies'],
  },
  {
    _id: 'user-03',
    name: 'Malwa Manager',
    email: 'mit.manager@vinayak.dev',
    role: 'manager',
    firmId: 'malwa-irrigation-traders',
    firmAccessIds: ['malwa-irrigation-traders'],
  },
] as const;

/** Fixed base date so the dataset is identical on every run. */
const BASE_DATE = Date.UTC(2026, 9, 1, 5, 30, 0); // 1 Oct 2026, 11:00 IST
const day = (n: number) => new Date(BASE_DATE + n * 86_400_000);

type CatalogItem = { name: string; unit: string; buy: number; sell: number; mrp: number; tax: number; qty: number; min: number };

/** 4 categories × firm and 7 products × firm, themed by business. */
const CATALOG: Record<string, { categories: [string, string][]; products: [number, CatalogItem][] }> = {
  SVA: {
    categories: [['Fertilizers', 'FERT'], ['Pesticides', 'PEST'], ['Seeds', 'SEED'], ['Tools', 'TOOL']],
    products: [
      [0, { name: 'Urea 45kg Bag', unit: 'bag', buy: 242, sell: 266.5, mrp: 270, tax: 5, qty: 180, min: 40 }],
      [0, { name: 'DAP 50kg Bag', unit: 'bag', buy: 1250, sell: 1350, mrp: 1400, tax: 5, qty: 95, min: 25 }],
      [1, { name: 'Chlorpyrifos 1L', unit: 'btl', buy: 410, sell: 480, mrp: 520, tax: 18, qty: 60, min: 15 }],
      [1, { name: 'Imidacloprid 250ml', unit: 'btl', buy: 280, sell: 340, mrp: 360, tax: 18, qty: 8, min: 10 }],
      [2, { name: 'Soybean JS-9560 30kg', unit: 'bag', buy: 2600, sell: 2900, mrp: 3000, tax: 0, qty: 40, min: 10 }],
      [2, { name: 'Wheat HI-1544 40kg', unit: 'bag', buy: 1800, sell: 2050, mrp: 2100, tax: 0, qty: 55, min: 12 }],
      [3, { name: 'Knapsack Sprayer 16L', unit: 'pcs', buy: 1450, sell: 1750, mrp: 1850, tax: 12, qty: 14, min: 4 }],
    ],
  },
  IAS: {
    categories: [['Seeds', 'SEED'], ['Fertilizers', 'FERT'], ['Micronutrients', 'MICR'], ['Organic', 'ORGN']],
    products: [
      [0, { name: 'Gram JG-14 30kg', unit: 'bag', buy: 2200, sell: 2450, mrp: 2500, tax: 0, qty: 70, min: 15 }],
      [0, { name: 'Maize Hybrid 4kg', unit: 'pkt', buy: 980, sell: 1150, mrp: 1200, tax: 0, qty: 120, min: 30 }],
      [1, { name: 'NPK 12:32:16 50kg', unit: 'bag', buy: 1420, sell: 1550, mrp: 1600, tax: 5, qty: 85, min: 20 }],
      [1, { name: 'MOP 50kg Bag', unit: 'bag', buy: 1550, sell: 1700, mrp: 1750, tax: 5, qty: 5, min: 10 }],
      [2, { name: 'Zinc Sulphate 5kg', unit: 'bag', buy: 320, sell: 395, mrp: 420, tax: 12, qty: 64, min: 15 }],
      [2, { name: 'Boron 20% 1kg', unit: 'pkt', buy: 180, sell: 230, mrp: 250, tax: 12, qty: 90, min: 20 }],
      [3, { name: 'Vermicompost 25kg', unit: 'bag', buy: 260, sell: 340, mrp: 360, tax: 0, qty: 150, min: 30 }],
    ],
  },
  MIT: {
    categories: [['Drip Irrigation', 'DRIP'], ['Sprinklers', 'SPRK'], ['Pipes', 'PIPE'], ['Pumps', 'PUMP']],
    products: [
      [0, { name: 'Drip Lateral 16mm 400m', unit: 'roll', buy: 3200, sell: 3750, mrp: 3900, tax: 12, qty: 45, min: 10 }],
      [0, { name: 'Inline Dripper 4LPH (100)', unit: 'pkt', buy: 420, sell: 520, mrp: 550, tax: 12, qty: 200, min: 40 }],
      [1, { name: 'Rain Gun Sprinkler', unit: 'pcs', buy: 5400, sell: 6300, mrp: 6500, tax: 12, qty: 12, min: 3 }],
      [1, { name: 'Mini Sprinkler Set', unit: 'set', buy: 850, sell: 1050, mrp: 1100, tax: 12, qty: 2, min: 5 }],
      [2, { name: 'PVC Pipe 75mm 6m', unit: 'pcs', buy: 610, sell: 720, mrp: 750, tax: 18, qty: 300, min: 60 }],
      [2, { name: 'HDPE Pipe 63mm 100m', unit: 'roll', buy: 7800, sell: 8900, mrp: 9200, tax: 18, qty: 18, min: 5 }],
      [3, { name: 'Submersible Pump 5HP', unit: 'pcs', buy: 24500, sell: 28500, mrp: 29500, tax: 18, qty: 6, min: 2 }],
    ],
  },
};

const CUSTOMER_NAMES: Record<string, [string, string, string][]> = {
  SVA: [['Ramesh Patel', 'Retail', 'Ujjain'], ['Kisan Seva Kendra', 'Wholesale', 'Nagda'], ['Suresh Chouhan', 'Retail', 'Tarana']],
  IAS: [['Mahesh Yadav', 'Retail', 'Indore'], ['Annadata Agro Centre', 'Wholesale', 'Mhow'], ['Dinesh Malviya', 'Retail', 'Depalpur']],
  MIT: [['Ganesh Farms', 'Wholesale', 'Dewas'], ['Prakash Jat', 'Retail', 'Sonkatch'], ['Shivam Agri Works', 'Wholesale', 'Bagli']],
};
const VENDOR_NAMES: Record<string, string[]> = {
  SVA: ['IFFCO Distributors', 'Bayer Crop Partner', 'MP Seeds Corporation'],
  IAS: ['Coromandel Agencies', 'Mahyco Seeds Depot', 'Tata Rallis Partner'],
  MIT: ['Jain Irrigation Dealer', 'Finolex Pipes Depot', 'Kirloskar Pumps Agency'],
};

export interface DemoData {
  firms: any[];
  users: Omit<(typeof DEMO_USERS)[number], never>[];
  categories: any[];
  products: any[];
  customers: any[];
  vendors: any[];
  accounts: any[];
  sales: any[];
  purchases: any[];
  purchaseOrders: any[];
  salesOrders: any[];
  quotations: any[];
  paymentsIn: any[];
  paymentsOut: any[];
  expenses: any[];
  transactions: any[];
  stockMovements: any[];
  notifications: any[];
  priceLists: any[];
  counters: { firmId: string; type: string; financialYear: string; sequence: number }[];
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');
const docNo = (prefix: string, fy: string, seq: number) => `${prefix}/${fy}/${pad(seq, 5)}`;

/** Owner user for each firm (for createdBy / notifications). */
function ownerFor(firmId: string): string {
  if (firmId === 'indore-agro-supplies') return 'user-02';
  if (firmId === 'malwa-irrigation-traders') return 'user-03';
  return 'user-01';
}

/** Build line items + totals for a document from (productIdx, qty) pairs. */
function buildDoc(products: any[], lines: [number, number][], discountRupees: number, useBuying = false) {
  const items: any[] = [];
  const calcs: any[] = [];
  for (const [idx, qty] of lines) {
    const p = products[idx];
    const priceRupees = (useBuying ? p.buyingPrice : p.sellingPrice) / 100;
    const c = computeLineTotalPaise({ price: priceRupees, quantity: qty, taxPct: p._taxPct });
    calcs.push(c);
    items.push({
      productId: p._id,
      name: p.name,
      code: p.code,
      quantity: qty,
      price: toPaise(priceRupees),
      buyingPrice: p.buyingPrice,
      taxPct: p._taxPct,
      lineTotal: c.lineTotal,
      image: null,
    });
  }
  const t = computeDocumentTotalsPaise({ items: calcs, discount: discountRupees });
  return { items, subtotal: t.subtotal, discount: t.discount, taxTotal: t.taxTotal, total: t.total };
}

export function buildDemoData(): DemoData {
  const out: DemoData = {
    firms: [],
    users: [...DEMO_USERS] as any,
    categories: [],
    products: [],
    customers: [],
    vendors: [],
    accounts: [],
    sales: [],
    purchases: [],
    purchaseOrders: [],
    salesOrders: [],
    quotations: [],
    paymentsIn: [],
    paymentsOut: [],
    expenses: [],
    transactions: [],
    stockMovements: [],
    notifications: [],
    priceLists: [],
    counters: [],
  };

  for (const f of DEMO_FIRMS) {
    const firmId = f._id;
    const code = f.code;
    const slug = code.toLowerCase();
    const owner = ownerFor(firmId);
    const audit = { firmId, createdBy: owner, updatedBy: owner, isDeleted: false, deletedAt: null };
    const fy = getFinancialYear(day(0));

    out.firms.push({
      ...f,
      status: 'active',
      logo: null,
      financialYear: fy,
      settings: { currency: 'INR', timezone: 'Asia/Kolkata', invoiceFooter: 'Thank you for your business!' },
      numberingSettings: { sale: 'INV', purchase: 'PUR', salesOrder: 'SO', purchaseOrder: 'PO', quotation: 'QUO' },
      createdBy: 'user-01',
      updatedBy: 'user-01',
      isDeleted: false,
      deletedAt: null,
      createdAt: day(-60),
      updatedAt: day(-60),
    });

    // ---- Categories (4) ----
    const cat = CATALOG[code];
    const categories = cat.categories.map(([name, c], i) => ({
      _id: `${slug}-cat-${pad(i + 1)}`,
      ...audit,
      name,
      code: c,
      description: `${name} range`,
      status: 'active',
      createdAt: day(-50 + i),
      updatedAt: day(-50 + i),
    }));
    out.categories.push(...categories);

    // ---- Products (7) ----
    const products = cat.products.map(([ci, p], i) => ({
      _id: `${slug}-prod-${pad(i + 1)}`,
      ...audit,
      name: p.name,
      code: `${code}-P${pad(i + 1, 3)}`,
      categoryId: categories[ci]._id,
      unit: p.unit,
      quantity: p.qty,
      minStock: p.min,
      buyingPrice: toPaise(p.buy),
      sellingPrice: toPaise(p.sell),
      mrp: toPaise(p.mrp),
      status: 'active',
      stockTracking: true,
      image: null,
      description: `${p.name} — demo product`,
      notes: '',
      createdAt: day(-45 + i),
      updatedAt: day(-45 + i),
      _taxPct: p.tax, // build-time helper, stripped before insert
    }));

    // ---- Accounts (3) ----
    const accounts = [
      { name: 'Cash in Hand', type: 'Cash', opening: 50_000, accountNumber: '', bankName: '' },
      { name: 'SBI Current A/c', type: 'Bank', opening: 250_000, accountNumber: `3010${pad(DEMO_FIRMS.indexOf(f) + 1, 4)}8899`, bankName: 'State Bank of India' },
      { name: 'UPI Collections', type: 'UPI', opening: 20_000, accountNumber: '', bankName: 'HDFC Bank' },
    ].map((a, i) => ({
      _id: `${slug}-acc-${pad(i + 1)}`,
      ...audit,
      name: a.name,
      type: a.type,
      openingBalance: toPaise(a.opening),
      currentBalance: toPaise(a.opening),
      status: 'active',
      accountNumber: a.accountNumber,
      bankName: a.bankName,
      notes: '',
      createdAt: day(-40),
      updatedAt: day(-40),
    }));

    // ---- Customers (3) ----
    const customers = CUSTOMER_NAMES[code].map(([name, type, city], i) => ({
      _id: `${slug}-cust-${pad(i + 1)}`,
      ...audit,
      code: `${code}-C${pad(i + 1, 3)}`,
      name,
      customerType: type,
      type: 'customer',
      contactPerson: name.split(' ')[0],
      phone: `+91 98${pad(DEMO_FIRMS.indexOf(f) + 1)}0${pad(i + 1)}${pad(i * 7 + 11)}00`,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
      address: `${10 + i}, Main Market`,
      city,
      state: 'Madhya Pradesh',
      pincode: '45' + pad(i + 1, 4),
      gstin: type === 'Wholesale' ? `23ABCDE${pad(i + 1, 4)}F1Z${i}` : '',
      openingBalance: toPaise(i === 0 ? 1500 : 0),
      currentBalance: toPaise(i === 0 ? 1500 : 0),
      creditLimit: toPaise(type === 'Wholesale' ? 200_000 : 50_000),
      status: 'active',
      notes: '',
      createdAt: day(-35 + i),
      updatedAt: day(-35 + i),
    }));

    // ---- Vendors (3) ----
    const vendors = VENDOR_NAMES[code].map((name, i) => ({
      _id: `${slug}-vend-${pad(i + 1)}`,
      ...audit,
      code: `${code}-V${pad(i + 1, 3)}`,
      name,
      contactPerson: 'Sales Desk',
      phone: `+91 97${pad(DEMO_FIRMS.indexOf(f) + 1)}1${pad(i + 1)}4400`,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@vendor.example`,
      address: `Industrial Area, ${f.city}`,
      gstin: `23VNDR${pad(i + 1, 4)}${code}1Z${i}`,
      openingBalance: 0,
      currentBalance: 0,
      status: 'active',
      notes: '',
      createdAt: day(-35 + i),
      updatedAt: day(-35 + i),
    }));

    // Running account balances for transactions (paise)
    const accBal: Record<string, number> = Object.fromEntries(accounts.map((a) => [a._id, a.openingBalance]));
    const txns: any[] = [];
    const pushTxn = (t: any) => {
      let balance = 0;
      if (t.accountId) {
        accBal[t.accountId] += t.amount;
        balance = accBal[t.accountId];
      }
      txns.push({
        _id: `${slug}-txn-${pad(txns.length + 1)}`,
        ...audit,
        transactionNumber: t.transactionNumber,
        type: t.type,
        date: t.date,
        amount: t.amount,
        debit: t.amount < 0 ? -t.amount : 0,
        credit: t.amount > 0 ? t.amount : 0,
        balance,
        accountId: t.accountId ?? null,
        customerId: t.customerId ?? null,
        vendorId: t.vendorId ?? null,
        productId: t.productId ?? null,
        referenceType: t.referenceType ?? null,
        referenceId: t.referenceId ?? null,
        description: t.description,
        createdAt: t.date,
        updatedAt: t.date,
      });
    };

    // ---- Purchases (2): first fully paid, second partially paid ----
    const purchaseLines: [number, number][][] = [[[0, 20], [2, 10]], [[4, 8], [6, 2]]];
    let pmtSeq = 0;
    purchaseLines.forEach((lines, i) => {
      const d = buildDoc(products, lines, 0, true);
      const date = day(1 + i * 3);
      const vendor = vendors[i];
      const number = docNo('PUR', fy, i + 1);
      const paid = i === 0 ? d.total : Math.round(d.total / 2);
      const id = `${slug}-pur-${pad(i + 1)}`;
      out.purchases.push({
        _id: id,
        ...audit,
        number,
        vendorId: vendor._id,
        vendorSnapshot: { id: vendor._id, name: vendor.name, code: vendor.code, phone: vendor.phone, gstin: vendor.gstin },
        vendorInvoiceNumber: `VB-${code}-${1001 + i}`,
        items: d.items.map(({ buyingPrice, ...rest }: any) => rest),
        subtotal: d.subtotal,
        discount: d.discount,
        taxTotal: d.taxTotal,
        total: d.total,
        advance: 0,
        paid,
        due: d.total - paid,
        paymentMode: 'Bank',
        status: paid >= d.total ? 'Paid' : 'Partially Paid',
        purchaseDate: date,
        notes: '',
        createdAt: date,
        updatedAt: date,
      });
      vendor.currentBalance += d.total - paid;
      pushTxn({ transactionNumber: number, type: 'purchase', date, amount: d.total, vendorId: vendor._id, referenceType: 'purchase', referenceId: id, description: `Purchase ${number} from ${vendor.name}` });
      // vendor payment (Payment Out) from Bank
      pmtSeq += 1;
      const pmtNo = docNo('PMT', fy, pmtSeq);
      const pmtId = `${slug}-pmt-${pad(pmtSeq)}`;
      out.paymentsOut.push({ _id: pmtId, ...audit, number: pmtNo, purchaseId: id, vendorId: vendor._id, expenseId: null, accountId: accounts[1]._id, amount: paid, paymentDate: date, mode: 'Bank', notes: '', status: 'active', createdAt: date, updatedAt: date });
      pushTxn({ transactionNumber: pmtNo, type: 'payment_out', date, amount: -paid, accountId: accounts[1]._id, vendorId: vendor._id, referenceType: 'payment_out', referenceId: pmtId, description: `Payment to ${vendor.name} for ${number}` });
    });

    // ---- Sales (3): paid / partially paid / unpaid ----
    const saleLines: [number, number][][] = [[[0, 5], [2, 2]], [[1, 3], [5, 4]], [[4, 2], [6, 1]]];
    let rcptSeq = 0;
    saleLines.forEach((lines, i) => {
      const d = buildDoc(products, lines, i === 1 ? 100 : 0);
      const date = day(8 + i * 4);
      const cust = customers[i];
      const number = docNo('INV', fy, i + 1);
      const id = `${slug}-sale-${pad(i + 1)}`;
      const paid = i === 0 ? d.total : i === 1 ? Math.round(d.total * 0.4) : 0;
      out.sales.push({
        _id: id,
        ...audit,
        number,
        documentNumber: number,
        type: 'Invoice',
        customerId: cust._id,
        customerSnapshot: { id: cust._id, name: cust.name, code: cust.code, phone: cust.phone, city: cust.city, gstin: cust.gstin },
        items: d.items,
        subtotal: d.subtotal,
        discount: d.discount,
        taxTotal: d.taxTotal,
        total: d.total,
        advance: 0,
        paid,
        due: d.total - paid,
        paymentMode: i === 0 ? 'Cash' : 'UPI',
        buyerType: 'Customer',
        saleType: cust.customerType,
        status: paid >= d.total ? 'Paid' : paid > 0 ? 'Partially Paid' : 'Pending',
        notes: '',
        saleDate: date,
        createdAt: date,
        updatedAt: date,
      });
      cust.currentBalance += d.total - paid;
      pushTxn({ transactionNumber: number, type: 'sale', date, amount: d.total, customerId: cust._id, referenceType: 'sale', referenceId: id, description: `Sale ${number} to ${cust.name}` });
      if (paid > 0) {
        rcptSeq += 1;
        const rcptNo = docNo('RCPT', fy, rcptSeq);
        const rcptId = `${slug}-rcpt-${pad(rcptSeq)}`;
        const acc = i === 0 ? accounts[0] : accounts[2];
        out.paymentsIn.push({ _id: rcptId, ...audit, number: rcptNo, invoiceId: id, customerId: cust._id, accountId: acc._id, amount: paid, paymentDate: date, mode: i === 0 ? 'Cash' : 'UPI', notes: '', status: 'active', createdAt: date, updatedAt: date });
        pushTxn({ transactionNumber: rcptNo, type: 'payment_in', date, amount: paid, accountId: acc._id, customerId: cust._id, referenceType: 'payment_in', referenceId: rcptId, description: `Receipt from ${cust.name} for ${number}` });
      }
    });

    // ---- Expenses (2) ----
    [
      { type: 'Operational', category: 'Rent', description: 'Shop rent', amount: 12_000, acc: 1 },
      { type: 'Operational', category: 'Transport', description: 'Local delivery charges', amount: 1_850, acc: 0 },
    ].forEach((e, i) => {
      const date = day(20 + i);
      const number = docNo('EXP', fy, i + 1);
      const id = `${slug}-exp-${pad(i + 1)}`;
      const amount = toPaise(e.amount);
      out.expenses.push({ _id: id, ...audit, number, type: e.type, category: e.category, description: e.description, amount, mode: e.acc === 0 ? 'Cash' : 'Bank', accountId: accounts[e.acc]._id, status: 'active', expenseDate: date, notes: '', createdAt: date, updatedAt: date });
      pushTxn({ transactionNumber: number, type: 'expense', date, amount: -amount, accountId: accounts[e.acc]._id, referenceType: 'expense', referenceId: id, description: `${e.category}: ${e.description}` });
    });

    // 2 purchases×2 + sale1(2) + sale2(2) + sale3(1) + 2 expenses = 11 per firm
    for (const a of accounts) a.currentBalance = accBal[a._id];
    out.transactions.push(...txns);

    // ---- Stock movements (3): stock_in, stock_out, adjustment ----
    const mv = [
      { p: 0, type: 'stock_in', qty: 20, ref: 'purchase', refId: `${slug}-pur-01`, notes: 'Received against purchase' },
      { p: 1, type: 'stock_out', qty: 3, ref: 'sale', refId: `${slug}-sale-02`, notes: 'Dispatched against invoice' },
      { p: 5, type: 'adjustment', qty: 2, ref: 'adjustment', refId: null, notes: 'Physical count correction' },
    ];
    mv.forEach((m, i) => {
      const p = products[m.p];
      const after = p.quantity;
      const before = m.type === 'stock_out' ? after + m.qty : after - m.qty;
      const date = day(5 + i * 4);
      out.stockMovements.push({
        _id: `${slug}-mov-${pad(i + 1)}`,
        ...audit,
        productId: p._id,
        type: m.type,
        quantity: m.qty,
        beforeQuantity: before,
        afterQuantity: after,
        referenceType: m.ref,
        referenceId: m.refId,
        sourceLocation: m.type === 'stock_out' ? 'Main Godown' : null,
        destinationLocation: m.type === 'stock_in' ? 'Main Godown' : null,
        notes: m.notes,
        performedBy: owner,
        movementDate: date,
        createdAt: date,
        updatedAt: date,
      });
    });

    // ---- Purchase orders (2): Confirmed, Draft ----
    [[[3, 15]], [[6, 3], [2, 6]]].forEach((lines, i) => {
      const d = buildDoc(products, lines as [number, number][], 0, true);
      const date = day(22 + i);
      const vendor = vendors[(i + 1) % vendors.length];
      out.purchaseOrders.push({
        _id: `${slug}-po-${pad(i + 1)}`,
        ...audit,
        number: docNo('PO', fy, i + 1),
        vendorId: vendor._id,
        vendorSnapshot: { id: vendor._id, name: vendor.name, code: vendor.code, phone: vendor.phone },
        items: d.items.map(({ buyingPrice, ...rest }: any) => rest),
        subtotal: d.subtotal,
        discount: d.discount,
        taxTotal: d.taxTotal,
        total: d.total,
        status: i === 0 ? 'Confirmed' : 'Draft',
        expectedDelivery: day(30 + i),
        receivedQty: 0,
        receivedItems: [],
        notes: '',
        createdAt: date,
        updatedAt: date,
      });
    });

    // ---- Sales orders (2): Confirmed, Draft ----
    [[[0, 10]], [[2, 3], [4, 1]]].forEach((lines, i) => {
      const d = buildDoc(products, lines as [number, number][], 0);
      const date = day(24 + i);
      const cust = customers[(i + 1) % customers.length];
      out.salesOrders.push({
        _id: `${slug}-so-${pad(i + 1)}`,
        ...audit,
        number: docNo('SO', fy, i + 1),
        customerId: cust._id,
        customerSnapshot: { id: cust._id, name: cust.name, code: cust.code, phone: cust.phone },
        items: d.items.map(({ buyingPrice, ...rest }: any) => rest),
        subtotal: d.subtotal,
        discount: d.discount,
        taxTotal: d.taxTotal,
        total: d.total,
        advance: 0,
        paymentMode: 'Cash',
        status: i === 0 ? 'Confirmed' : 'Draft',
        expectedDelivery: day(32 + i),
        fulfilledQty: 0,
        fulfilledItems: [],
        notes: '',
        createdAt: date,
        updatedAt: date,
      });
    });

    // ---- Quotations (2): Accepted, Sent ----
    [[[1, 6], [5, 2]], [[6, 1]]].forEach((lines, i) => {
      const d = buildDoc(products, lines as [number, number][], i === 0 ? 50 : 0);
      const date = day(26 + i);
      const cust = customers[i % customers.length];
      out.quotations.push({
        _id: `${slug}-quo-${pad(i + 1)}`,
        ...audit,
        number: docNo('QUO', fy, i + 1),
        customerId: cust._id,
        customerSnapshot: { id: cust._id, name: cust.name, code: cust.code, phone: cust.phone },
        items: d.items.map(({ buyingPrice, ...rest }: any) => rest),
        subtotal: d.subtotal,
        discount: d.discount,
        taxTotal: d.taxTotal,
        total: d.total,
        status: i === 0 ? 'Accepted' : 'Sent',
        quotationDate: date,
        expiryDate: day(41 + i),
        notes: '',
        createdAt: date,
        updatedAt: date,
      });
    });

    // ---- Price list (1, extra; not part of target counts) ----
    out.priceLists.push({
      _id: `${slug}-pl-01`,
      ...audit,
      name: 'Wholesale Rates',
      status: 'active',
      effectiveFrom: day(0),
      effectiveTo: null,
      items: products.slice(0, 4).map((p) => ({ productId: p._id, price: Math.round(p.sellingPrice * 0.95), discount: 0, tax: p._taxPct })),
      createdAt: day(0),
      updatedAt: day(0),
    });

    // ---- Notifications (3) ----
    const lowStock = products.find((p) => p.quantity < p.minStock)!;
    const recipients = firmId === 'shree-vinayak-agency' ? ['user-01', 'user-01', 'user-01'] : [owner, owner, 'user-01'];
    [
      { type: 'low_stock', title: 'Low stock alert', message: `${lowStock.name} is below minimum stock (${lowStock.quantity}/${lowStock.minStock}).`, rt: 'product', rid: lowStock._id },
      { type: 'payment_due', title: 'Payment pending', message: `Invoice ${docNo('INV', fy, 3)} is awaiting payment.`, rt: 'sale', rid: `${slug}-sale-03` },
      { type: 'quotation_accepted', title: 'Quotation accepted', message: `Quotation ${docNo('QUO', fy, 1)} was accepted by the customer.`, rt: 'quotation', rid: `${slug}-quo-01` },
    ].forEach((n, i) => {
      const date = day(28 + i);
      out.notifications.push({
        _id: `${slug}-ntf-${pad(i + 1)}`,
        firmId,
        createdBy: owner,
        updatedBy: owner,
        isDeleted: false,
        deletedAt: null,
        userId: recipients[i],
        type: n.type,
        title: n.title,
        message: n.message,
        read: i === 2,
        readAt: i === 2 ? date : null,
        referenceType: n.rt,
        referenceId: n.rid,
        createdAt: date,
      });
    });

    // Counters so newly created documents continue the sequence.
    const counts: Record<string, number> = { sale: 3, purchase: 2, sales_order: 2, purchase_order: 2, quotation: 2, payment_in: rcptSeq, payment_out: pmtSeq, expense: 2 };
    for (const [type, sequence] of Object.entries(counts)) out.counters.push({ firmId, type, financialYear: fy, sequence });

    out.products.push(...products.map(({ _taxPct, ...rest }) => rest));
    out.customers.push(...customers);
    out.vendors.push(...vendors);
    out.accounts.push(...accounts);
  }
  return out;
}
