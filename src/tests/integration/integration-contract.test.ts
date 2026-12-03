/**
 * Regression tests for the frontend-integration contract:
 * dashboard purchase aggregation, duplicate receipt/fulfil quantities,
 * notification shape, inventory transfer, farmer subsidy and finance
 * reconciliation.
 */
import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, login, http, API, USERS, SVA } from '../helpers/api.js';
import { AccountModel } from '../../modules/accounts/account.model.js';
import { TransactionModel } from '../../modules/transactions/transaction.model.js';

describeDb('frontend integration contract', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  const F = `/firms/${SVA}`;
  const qty = async (id: string) => (await sa.get(`${F}/products/${id}`)).body.data.quantity as number;

  beforeAll(async () => {
    sa = as(await login(USERS.superAdmin));
  });

  it('dashboard purchaseTotal/purchaseDue aggregate purchases, not sales', async () => {
    const purchases = (await sa.get(`${F}/purchases?pageSize=200`)).body.data as any[];
    const sales = (await sa.get(`${F}/sales?pageSize=200`)).body.data as any[];
    const active = (rows: any[]) => rows.filter((r) => r.status !== 'Cancelled');
    const sum = (rows: any[], f: string) => Math.round(active(rows).reduce((s, r) => s + r[f], 0) * 100) / 100;

    const res = await sa.get(`${F}/dashboard/summary`);
    expect(res.status).toBe(200);
    expect(res.body.data.purchaseTotal).toBeCloseTo(sum(purchases, 'total'), 2);
    expect(res.body.data.purchaseDue).toBeCloseTo(sum(purchases, 'due'), 2);
    expect(res.body.data.salesTotal).toBeCloseTo(sum(sales, 'total'), 2);
    expect(res.body.data.purchaseTotal).not.toBe(res.body.data.salesTotal);
  });

  it('PO receipt aggregates duplicate request lines per product', async () => {
    const po = (await sa.get(`${F}/purchase-orders/sva-po-01`)).body.data;
    expect(po.status).toBe('Confirmed');
    const line = po.items[0];
    const before = await qty(line.productId);

    // Two lines whose sum exceeds the ordered quantity must be rejected atomically.
    const bad = await sa.post(`${F}/purchase-orders/sva-po-01/receive`, {
      items: [{ productId: line.productId, quantity: line.quantity - 1 }, { productId: line.productId, quantity: 2 }],
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(await qty(line.productId)).toBe(before);

    // Splitting the full quantity across lines is fine.
    const good = await sa.post(`${F}/purchase-orders/sva-po-01/receive`, {
      items: [{ productId: line.productId, quantity: line.quantity - 1 }, { productId: line.productId, quantity: 1 }],
    });
    expect(good.status).toBe(200);
    expect(good.body.data.status).toBe('Received');
    expect(await qty(line.productId)).toBe(before + line.quantity);

    const again = await sa.post(`${F}/purchase-orders/sva-po-01/receive`, { items: [{ productId: line.productId, quantity: 1 }] });
    expect(again.status).toBe(400);
  });

  it('SO fulfilment aggregates duplicate request lines per product', async () => {
    const so = (await sa.get(`${F}/sales-orders/sva-so-01`)).body.data;
    const line = so.items[0];
    const before = await qty(line.productId);
    const bad = await sa.post(`${F}/sales-orders/sva-so-01/fulfill`, {
      items: [{ productId: line.productId, quantity: line.quantity }, { productId: line.productId, quantity: 1 }],
    });
    expect(bad.status).toBe(400);
    expect(await qty(line.productId)).toBe(before);
  });

  it('notifications list returns { notifications, unread } with pagination meta', async () => {
    const res = await sa.get(`${F}/notifications`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.notifications)).toBe(true);
    expect(typeof res.body.data.unread).toBe('number');
    expect(res.body.meta).toMatchObject({ page: 1 });
    const unreadBefore = res.body.data.unread;
    const target = res.body.data.notifications.find((n: any) => !n.read);
    if (target) {
      expect((await sa.patch(`${F}/notifications/${target.id}/read`)).status).toBe(200);
      expect((await sa.get(`${F}/notifications`)).body.data.unread).toBe(unreadBefore - 1);
    }
  });

  it('inventory transfer moves stock between two products of the same firm', async () => {
    const a = await qty('sva-prod-06');
    const b = await qty('sva-prod-07');
    const res = await sa.post(`${F}/inventory/transfers`, { fromProductId: 'sva-prod-06', toProductId: 'sva-prod-07', quantity: 1, notes: 'repack' });
    expect(res.status).toBe(201);
    expect(res.body.data.from.quantity).toBe(a - 1);
    expect(res.body.data.to.quantity).toBe(b + 1);
    expect(await qty('sva-prod-06')).toBe(a - 1);
    expect(await qty('sva-prod-07')).toBe(b + 1);

    const tooMuch = await sa.post(`${F}/inventory/transfers`, { fromProductId: 'sva-prod-06', toProductId: 'sva-prod-07', quantity: a + 100 });
    expect(tooMuch.status).toBe(409);
    expect(tooMuch.body.error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('farmer subsidy is computed server-side and reduces only the customer payable', async () => {
    const res = await sa.post(`${F}/sales`, {
      customerId: 'sva-cust-03',
      items: [{ productId: 'sva-prod-02', quantity: 1, price: 1000, taxPct: 0 }],
      farmerType: 'Small Farmer',
      subsidyRate: 45,
      grossTotal: 1, subsidyAmount: undefined, total: 1, // client totals are ignored
    });
    expect(res.status).toBe(201);
    const s = res.body.data;
    expect(s.grossTotal).toBe(1000);
    expect(s.subsidyRate).toBe(45);
    expect(s.subsidyAmount).toBe(450);
    expect(s.total).toBe(550);
    expect(s.due).toBe(550);
    expect(s.farmerType).toBe('Small Farmer');

    const explicit = await sa.post(`${F}/sales`, {
      customerId: 'sva-cust-03',
      items: [{ productId: 'sva-prod-02', quantity: 1, price: 100 }],
      farmerType: 'Big Farmer', subsidyAmount: 5000,
    });
    expect(explicit.status).toBe(201);
    expect(explicit.body.data.subsidyAmount).toBe(100); // clamped to the gross bill
    expect(explicit.body.data.total).toBe(0);
    expect(explicit.body.data.status).toBe('Paid');
  });

  it('sales-order subsidy is stored and carried over when converting to a sale', async () => {
    const created = await sa.post(`${F}/sales-orders`, {
      customerId: 'sva-cust-03',
      items: [{ productId: 'sva-prod-02', quantity: 1, price: 1000, taxPct: 0 }],
      farmerType: 'Big Farmer',
      subsidyRate: 55,
    });
    expect(created.status).toBe(201);
    const so = created.body.data;
    expect(so.grossTotal).toBe(1000);
    expect(so.subsidyAmount).toBe(550);
    expect(so.total).toBe(450);
    expect((await sa.post(`${F}/sales-orders/${so.id}/confirm`)).status).toBe(200);
    const sale = await sa.post(`${F}/sales-orders/${so.id}/convert-to-sale`);
    expect(sale.status).toBe(201);
    expect(sale.body.data.grossTotal).toBe(1000);
    expect(sale.body.data.subsidyAmount).toBe(550);
    expect(sale.body.data.total).toBe(450);
    expect(sale.body.data.farmerType).toBe('Big Farmer');
  });

  it('advance without advanceAccountId is rejected and leaves no trace', async () => {
    const before = await qty('sva-prod-02');
    const res = await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-02', quantity: 1 }], advance: 10 });
    expect(res.status).toBe(400);
    expect(await qty('sva-prod-02')).toBe(before);
  });

  it('finance mutations keep every account reconciled (opening + Σ txns = current)', async () => {
    const accounts = (await sa.get(`${F}/accounts`)).body.data as any[];
    const [a1, a2] = accounts;
    expect((await sa.post(`${F}/expenses`, { type: 'Operational', category: 'Tea', amount: 120.5, accountId: a1.id })).status).toBe(201);
    expect((await sa.post(`${F}/fund-transfers`, { fromAccountId: a1.id, toAccountId: a2.id, amount: 50 })).status).toBe(201);
    expect((await sa.post(`${F}/payments-in`, { customerId: 'sva-cust-01', accountId: a2.id, amount: 10 })).status).toBe(201);

    const over = await sa.post(`${F}/fund-transfers`, { fromAccountId: a1.id, toAccountId: a2.id, amount: 1e9 });
    expect(over.status).toBeGreaterThanOrEqual(400);

    for (const acc of await AccountModel.find({ firmId: SVA }).lean()) {
      const agg = await TransactionModel.aggregate([
        { $match: { firmId: SVA, accountId: acc._id, isDeleted: false } },
        { $group: { _id: null, sum: { $sum: '$amount' } } },
      ]);
      expect(acc.currentBalance).toBe(acc.openingBalance + (agg[0]?.sum ?? 0));
    }
  });

  it('document numbers use the firm prefix from Settings → Document', async () => {
    const patched = await sa.patch(F, { numberingSettings: { sale: 'SVA', purchase: 'PUR', salesOrder: 'SO', purchaseOrder: 'PO', quotation: 'QUO' } });
    expect(patched.status).toBe(200);
    const res = await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-02', quantity: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.number).toMatch(/^SVA\//);
    // Invalid prefixes fall back to the default.
    await sa.patch(F, { numberingSettings: { sale: 'bad prefix!' } });
    const fallback = await sa.post(`${F}/sales`, { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-02', quantity: 1 }] });
    expect(fallback.body.data.number).toMatch(/^INV\//);
    await sa.patch(F, { numberingSettings: { sale: 'INV', purchase: 'PUR', salesOrder: 'SO', purchaseOrder: 'PO', quotation: 'QUO' } });
  });

  it('firm endpoints require authentication and work with a token', async () => {
    expect((await http().get(`${API}/firms`)).status).toBe(401);
    expect((await http().patch(`${API}${F}`).send({ phone: '1' })).status).toBe(401);
    const list = await sa.get('/firms');
    expect(list.status).toBe(200);
    expect((list.body.data as any[]).some((f) => f.id === SVA)).toBe(true);
    const patched = await sa.patch(F, { phone: '8989938999', settings: { defaultMinStock: 7 } });
    expect(patched.status).toBe(200);
    expect(patched.body.data.phone).toBe('8989938999');
    const fresh = (await sa.get(F)).body.data;
    expect(fresh.settings.defaultMinStock).toBe(7);
    expect(fresh.name).toBeTruthy(); // omitted fields are untouched
  });
});
