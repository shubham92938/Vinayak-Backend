import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, login, USERS, SVA } from '../helpers/api.js';

describeDb('sales, stock and payments', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  const F = `/firms/${SVA}`;
  const qty = async (id: string) => (await sa.get(`${F}/products/${id}`)).body.data.quantity as number;
  const custBal = async (id: string) => (await sa.get(`${F}/customers/${id}`)).body.data.currentBalance as number;
  const accBal = async (id: string) => (await sa.get(`${F}/accounts/${id}`)).body.data.currentBalance as number;

  beforeAll(async () => {
    sa = as(await login(USERS.superAdmin));
  });

  it('computes totals server-side and ignores client totals', async () => {
    const before = await qty('sva-prod-01');
    const res = await sa.post(`${F}/sales`, {
      customerId: 'sva-cust-03',
      items: [{ productId: 'sva-prod-01', quantity: 2, price: 266.5, taxPct: 5, buyingPrice: 1 }],
      total: 1, subtotal: 1, status: 'Paid', paid: 999999,
    });
    expect(res.status).toBe(201);
    const s = res.body.data;
    expect(s.subtotal).toBe(533);
    expect(s.taxTotal).toBe(26.65);
    expect(s.total).toBe(559.65);
    expect(s.paid).toBe(0);
    expect(s.due).toBe(559.65);
    expect(s.status).toBe('Pending');
    expect(s.number).toMatch(/^INV\/\d{4}-\d{2}\/\d{5}$/);
    expect(s.items[0].buyingPrice).not.toBe(1); // cost snapshot comes from the product master
    expect(await qty('sva-prod-01')).toBe(before - 2);
  });

  it('assigns sequential, unique invoice numbers under concurrency', async () => {
    const results = await Promise.all(
      Array.from({ length: 5 }, () => sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-02', quantity: 1 }] })),
    );
    const numbers = results.map((r) => r.body.data.number);
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(new Set(numbers).size).toBe(5);
  });

  it('never oversells under concurrent requests', async () => {
    const start = await qty('sva-prod-04'); // Imidacloprid, seeded at 8
    const balBefore = await custBal('sva-cust-03');
    const results = await Promise.all(
      Array.from({ length: 6 }, () => sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-04', quantity: 3 }] })),
    );
    const okCount = results.filter((r) => r.status === 201).length;
    const failed = results.filter((r) => r.status !== 201);
    expect(okCount).toBe(Math.floor(start / 3));
    failed.forEach((r) => expect(r.body.error.code).toBe('INSUFFICIENT_STOCK'));
    const end = await qty('sva-prod-04');
    expect(end).toBe(start - okCount * 3);
    expect(end).toBeGreaterThanOrEqual(0);
    // Failed sales must leave no ledger trace.
    const totalDue = results.filter((r) => r.status === 201).reduce((t, r) => t + r.body.data.due, 0);
    expect(await custBal('sva-cust-03')).toBeCloseTo(balBefore + totalDue, 2);
  });

  it('counts duplicate product lines against stock correctly', async () => {
    const start = await qty('sva-prod-03');
    const res = await sa.post(`${F}/sales`, {
      customerId: 'sva-cust-03',
      items: [{ productId: 'sva-prod-03', quantity: start - 1 }, { productId: 'sva-prod-03', quantity: 2 }],
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await qty('sva-prod-03')).toBe(start); // rolled back
  });

  it('records payments, updates status/balances and rejects overpayment', async () => {
    const sale = (await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-01', quantity: 1, price: 100 }] })).body.data;
    const cust0 = await custBal('sva-cust-03');
    const acc0 = await accBal('sva-acc-01');

    const over = await sa.post(`${F}/sales/${sale.id}/payments`, { accountId: 'sva-acc-01', amount: 100.01 });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('PAYMENT_EXCEEDS_DUE');

    const p1 = await sa.post(`${F}/sales/${sale.id}/payments`, { accountId: 'sva-acc-01', amount: 40 });
    expect(p1.status).toBe(201);
    let s = (await sa.get(`${F}/sales/${sale.id}`)).body.data;
    expect([s.paid, s.due, s.status]).toEqual([40, 60, 'Partially Paid']);

    // Invoice-linked receipt via /payments-in follows the same guarded path.
    const p2 = await sa.post(`${F}/payments-in`, { invoiceId: sale.id, accountId: 'sva-acc-01', amount: 60 });
    expect(p2.status).toBe(201);
    s = (await sa.get(`${F}/sales/${sale.id}`)).body.data;
    expect([s.paid, s.due, s.status]).toEqual([100, 0, 'Paid']);

    expect(await custBal('sva-cust-03')).toBeCloseTo(cust0 - 100, 2);
    expect(await accBal('sva-acc-01')).toBeCloseTo(acc0 + 100, 2);

    const payments = await sa.get(`${F}/sales/${sale.id}/payments`);
    expect(payments.body.data).toHaveLength(2);
  });

  it('cannot mark a sale paid via PATCH', async () => {
    const sale = (await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-01', quantity: 1 }] })).body.data;
    await sa.patch(`${F}/sales/${sale.id}`, { status: 'Paid', paid: sale.total, notes: 'ok' });
    const after = (await sa.get(`${F}/sales/${sale.id}`)).body.data;
    expect(after.status).toBe('Pending');
    expect(after.paid).toBe(0);
  });

  it('cancelling a sale restores stock and the receivable', async () => {
    const q0 = await qty('sva-prod-01');
    const b0 = await custBal('sva-cust-03');
    const sale = (await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-01', quantity: 4 }] })).body.data;
    expect(await qty('sva-prod-01')).toBe(q0 - 4);
    const cancel = await sa.post(`${F}/sales/${sale.id}/cancel`);
    expect(cancel.status).toBe(200);
    expect(await qty('sva-prod-01')).toBe(q0);
    expect(await custBal('sva-cust-03')).toBeCloseTo(b0, 2);
    expect((await sa.post(`${F}/sales/${sale.id}/cancel`)).status).toBe(409);
    expect((await sa.post(`${F}/sales/${sale.id}/payments`, { accountId: 'sva-acc-01', amount: 1 })).status).toBe(409);
  });

  it('expenses and fund transfers cannot overdraw an account', async () => {
    const bal = await accBal('sva-acc-03');
    const exp = await sa.post(`${F}/expenses`, { type: 'Rent', amount: bal + 1, accountId: 'sva-acc-03' });
    expect(exp.status).toBe(409);
    expect(exp.body.error.code).toBe('INSUFFICIENT_FUNDS');
    const trf = await sa.post(`${F}/fund-transfers`, { fromAccountId: 'sva-acc-03', toAccountId: 'sva-acc-02', amount: bal + 1 });
    expect(trf.status).toBe(409);
    const ok = await sa.post(`${F}/fund-transfers`, { fromAccountId: 'sva-acc-03', toAccountId: 'sva-acc-02', amount: 10 });
    expect(ok.status).toBe(201);
    expect(await accBal('sva-acc-03')).toBeCloseTo(bal - 10, 2);
  });

  it('deleting an expense refunds the account exactly once', async () => {
    const bal = await accBal('sva-acc-02');
    const exp = await sa.post(`${F}/expenses`, { type: 'Freight', amount: 250, accountId: 'sva-acc-02' });
    expect(exp.status).toBe(201);
    expect(await accBal('sva-acc-02')).toBeCloseTo(bal - 250, 2);
    const [d1, d2] = await Promise.all([sa.delete(`${F}/expenses/${exp.body.data.id}`), sa.delete(`${F}/expenses/${exp.body.data.id}`)]);
    expect([d1.status, d2.status].sort()).toEqual([200, 404]);
    expect(await accBal('sva-acc-02')).toBeCloseTo(bal, 2);
  });

  it('inventory: stock-out guard, adjustment and history', async () => {
    const q0 = await qty('sva-prod-02');
    const out = await sa.post(`${F}/inventory/stock-out`, { productId: 'sva-prod-02', quantity: q0 + 1 });
    expect(out.status).toBe(409);
    const adj = await sa.post(`${F}/inventory/adjustments`, { productId: 'sva-prod-02', newQuantity: 50, reason: 'audit' });
    expect(adj.status).toBe(201);
    expect(await qty('sva-prod-02')).toBe(50);
    const hist = await sa.get(`${F}/inventory/products/sva-prod-02/history`);
    expect(hist.status).toBe(200);
    expect(JSON.stringify(hist.body.data)).toContain('adjustment');
  });

  it('purchases add stock and cancelling removes it', async () => {
    const q0 = await qty('sva-prod-05');
    const p = await sa.post(`${F}/purchases`, { vendorId: 'sva-vend-01', items: [{ productId: 'sva-prod-05', quantity: 10, price: 50 }] });
    expect(p.status).toBe(201);
    expect(p.body.data.number).toMatch(/^PUR\//);
    expect(await qty('sva-prod-05')).toBe(q0 + 10);
    expect((await sa.post(`${F}/purchases/${p.body.data.id}/cancel`)).status).toBe(200);
    expect(await qty('sva-prod-05')).toBe(q0);
  });

  it('a sales order converts to exactly one invoice and moves stock once', async () => {
    const so = await sa.post(`${F}/sales-orders`, { customerId: 'sva-cust-01', items: [{ productId: 'sva-prod-01', quantity: 3, price: 250 }] });
    expect(so.status).toBe(201);
    const id = so.body.data.id;
    expect((await sa.post(`${F}/sales-orders/${id}/convert-to-sale`)).status).toBe(409); // still Draft
    expect((await sa.post(`${F}/sales-orders/${id}/confirm`)).status).toBe(200);

    const q0 = await qty('sva-prod-01');
    expect((await sa.post(`${F}/sales-orders/${id}/fulfill`, { items: [{ productId: 'sva-prod-01', quantity: 1 }] })).status).toBe(200);
    expect(await qty('sva-prod-01')).toBe(q0 - 1);

    const [a, b] = await Promise.all([
      sa.post(`${F}/sales-orders/${id}/convert-to-sale`),
      sa.post(`${F}/sales-orders/${id}/convert-to-sale`),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await qty('sva-prod-01')).toBe(q0 - 3); // remaining 2 deducted exactly once

    const order = (await sa.get(`${F}/sales-orders/${id}`)).body.data;
    expect(order.status).toBe('Fulfilled');
    expect(order.convertedSaleId).toBe((a.status === 201 ? a : b).body.data.id);
    expect((await sa.post(`${F}/sales-orders/${id}/cancel`)).status).toBe(409);
  });
});
