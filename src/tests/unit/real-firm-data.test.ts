import { describe, it, expect } from 'vitest';
import { buildRealFirmData } from '../../seed/real-firm.js';
import { REAL_PRODUCTS, REAL_SALES, REAL_PURCHASES, REAL_EXPENSES, REAL_BALANCES } from '../../seed/real-firm-data.js';

const data = buildRealFirmData({ id: 'u1', email: 'owner@example.com', name: 'Owner', passwordHash: 'x', role: 'firm_admin' });
const rupees = (p: number) => p / 100;

describe('real firm dataset (Shree Vinayak Agency)', () => {
  it('imports every exported row', () => {
    expect(data.products).toHaveLength(90);
    expect(REAL_PRODUCTS).toHaveLength(90);
    expect(data.sales).toHaveLength(REAL_SALES.length);
    expect(data.purchases).toHaveLength(REAL_PURCHASES.length);
    expect(data.expenses).toHaveLength(REAL_EXPENSES.length);
    expect(data.categories.map((c) => c.name).sort()).toEqual(['DRIP', 'MINI', 'MINI SPRINKLER', 'POTATO SEED', 'PVC PIPE & FITTING', 'SPRAY PIPE']);
  });

  it('assigns unique product codes and resolves every category', () => {
    expect(new Set(data.products.map((p) => p.code)).size).toBe(90);
    const catIds = new Set(data.categories.map((c) => c._id));
    expect(data.products.every((p) => catIds.has(p.categoryId))).toBe(true);
    expect(data.products.every((p) => Number.isInteger(p.buyingPrice) && Number.isInteger(p.sellingPrice))).toBe(true);
    expect(data.products.find((p) => p.name === 'gromate')!.buyingPrice).toBe(250); // ₹2.50 in paise
  });

  it('matches the Inventory report and explains stock with opening movements', () => {
    const total = data.products.reduce((s, p) => s + p.quantity, 0);
    expect(total).toBe(REAL_PRODUCTS.reduce((s, p) => s + p.quantity, 0));
    expect(data.products.find((p) => p.name === 'J-32MM PLAIN TUBE CLASS 2')!.quantity).toBe(16200);
    for (const p of data.products) {
      const moved = data.stockMovements.filter((m) => m.productId === p._id).reduce((s, m) => s + m.quantity, 0);
      expect(moved).toBe(p.quantity);
    }
    expect(data.priceLists[0].items).toHaveLength(90);
  });

  it('reconciles accounts to the Balance report', () => {
    const [cash, online] = data.accounts;
    expect(rupees(cash.currentBalance)).toBe(REAL_BALANCES.cash);
    expect(rupees(online.currentBalance)).toBe(REAL_BALANCES.online);
    for (const acc of data.accounts) {
      const sum = data.transactions.filter((t) => t.accountId === acc._id).reduce((s, t) => s + t.amount, 0);
      expect(acc.openingBalance + sum).toBe(acc.currentBalance);
    }
  });

  it('derives receivables and payables from the bills', () => {
    const receivable = data.customers.reduce((s, c) => s + c.currentBalance, 0);
    const payable = data.vendors.reduce((s, v) => s + v.currentBalance, 0);
    expect(rupees(receivable)).toBe(1_410_903);
    expect(rupees(payable)).toBe(3_085_065);
    expect(data.sales.find((s) => s.number === 'ORD-001731')!.status).toBe('Paid');
    expect(data.sales.find((s) => s.number === 'ORD-001735')!.status).toBe('Partially Paid');
    expect(data.sales.find((s) => s.number === 'ORD-001919')!.type).toBe('Challan');
    expect(data.sales.every((s) => s.due === s.total - s.paid)).toBe(true);
  });

  it('creates a firm-scoped admin and no other firm', () => {
    expect(data.user.role).toBe('firm_admin');
    expect(data.user.firmAccessIds).toEqual(['shree-vinayak-agency']);
    const firmIds = new Set([...data.products, ...data.sales, ...data.purchases, ...data.transactions].map((d) => d.firmId));
    expect([...firmIds]).toEqual(['shree-vinayak-agency']);
  });
});
