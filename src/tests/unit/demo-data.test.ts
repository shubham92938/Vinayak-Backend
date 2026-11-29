import { describe, it, expect } from 'vitest';
import { buildDemoData } from '../../seed/demo-data.js';

describe('demo seed data', () => {
  const d = buildDemoData();

  it('is deterministic', () => {
    expect(JSON.stringify(buildDemoData())).toBe(JSON.stringify(d));
  });

  it('matches the target counts', () => {
    expect({
      firms: d.firms.length, users: d.users.length, categories: d.categories.length, products: d.products.length,
      customers: d.customers.length, accounts: d.accounts.length, sales: d.sales.length, purchases: d.purchases.length,
      purchaseOrders: d.purchaseOrders.length, salesOrders: d.salesOrders.length, quotations: d.quotations.length,
      expenses: d.expenses.length, transactions: d.transactions.length, stockMovements: d.stockMovements.length,
      notifications: d.notifications.length, vendors: d.vendors.length,
    }).toEqual({
      firms: 3, users: 3, categories: 12, products: 21, customers: 9, accounts: 9, sales: 9, purchases: 6,
      purchaseOrders: 6, salesOrders: 6, quotations: 6, expenses: 6, transactions: 33, stockMovements: 9,
      notifications: 9, vendors: 9,
    });
  });

  it('uses the documented firm and user ids', () => {
    expect(d.firms.map((f) => f._id)).toEqual(['shree-vinayak-agency', 'indore-agro-supplies', 'malwa-irrigation-traders']);
    expect(d.users.map((u: any) => [u._id, u.role])).toEqual([
      ['user-01', 'super_admin'], ['user-02', 'firm_admin'], ['user-03', 'manager'],
    ]);
  });

  it('only references records of the same firm', () => {
    const owner = new Map<string, string>();
    for (const k of ['categories', 'products', 'customers', 'vendors', 'accounts', 'sales', 'purchases'] as const) {
      for (const doc of d[k]) owner.set(doc._id, doc.firmId);
    }
    const refs: [any, string][] = [];
    for (const p of d.products) refs.push([p, p.categoryId]);
    for (const k of ['sales', 'salesOrders', 'quotations'] as const) for (const doc of d[k]) { refs.push([doc, doc.customerId]); doc.items.forEach((i: any) => refs.push([doc, i.productId])); }
    for (const k of ['purchases', 'purchaseOrders'] as const) for (const doc of d[k]) { refs.push([doc, doc.vendorId]); doc.items.forEach((i: any) => refs.push([doc, i.productId])); }
    for (const t of d.transactions) for (const f of ['accountId', 'customerId', 'vendorId']) if (t[f]) refs.push([t, t[f]]);
    for (const m of d.stockMovements) refs.push([m, m.productId]);
    for (const [doc, id] of refs) expect(owner.get(id), `${doc._id} -> ${id}`).toBe(doc.firmId);
  });

  it('keeps document totals consistent (total = paid + due)', () => {
    for (const s of [...d.sales, ...d.purchases]) {
      expect(s.paid + s.due).toBe(s.total);
      expect(Number.isInteger(s.total)).toBe(true);
    }
  });
});
