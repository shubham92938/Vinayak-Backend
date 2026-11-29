import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, login, USERS, IAS } from '../helpers/api.js';

describeDb('ledger masters & codes', () => {
  useTestDatabase();
  let ias: ReturnType<typeof as>;
  const F = `/firms/${IAS}`;

  beforeAll(async () => {
    ias = as(await login(USERS.iasAdmin));
  });

  it('currentBalance starts at openingBalance and is never client-settable', async () => {
    const c = await ias.post(`${F}/customers`, { code: 'L-C1', name: 'Ledger Cust', openingBalance: 100, currentBalance: 99999 });
    expect(c.status).toBe(201);
    expect(c.body.data.currentBalance).toBe(100);
    await ias.patch(`${F}/customers/${c.body.data.id}`, { currentBalance: 5 });
    expect((await ias.get(`${F}/customers/${c.body.data.id}`)).body.data.currentBalance).toBe(100);

    const a = await ias.post(`${F}/accounts`, { name: 'Petty', openingBalance: 500, currentBalance: 1e9 });
    expect(a.status).toBe(201);
    expect(a.body.data.currentBalance).toBe(500);
  });

  it('editing openingBalance shifts currentBalance by the delta, preserving activity', async () => {
    const c = (await ias.post(`${F}/customers`, { code: 'L-C2', name: 'Delta Cust', openingBalance: 150 })).body.data;
    const sale = await ias.post(`${F}/sales`, { customerId: c.id, items: [{ productId: 'ias-prod-01', quantity: 1, price: 40 }] });
    expect(sale.status).toBe(201);
    const due = sale.body.data.due;
    expect((await ias.get(`${F}/customers/${c.id}`)).body.data.currentBalance).toBeCloseTo(150 + due, 2);

    await ias.patch(`${F}/customers/${c.id}`, { openingBalance: 100 });
    expect((await ias.get(`${F}/customers/${c.id}`)).body.data.currentBalance).toBeCloseTo(100 + due, 2);

    const v = (await ias.post(`${F}/vendors`, { code: 'L-V1', name: 'Delta Vendor', openingBalance: 20 })).body.data;
    await ias.patch(`${F}/vendors/${v.id}`, { openingBalance: 35 });
    expect((await ias.get(`${F}/vendors/${v.id}`)).body.data.currentBalance).toBe(35);
  });

  it('codes are unique per firm but reusable after soft delete', async () => {
    const first = await ias.post(`${F}/customers`, { code: 'DUP-1', name: 'One' });
    expect(first.status).toBe(201);
    const dup = await ias.post(`${F}/customers`, { code: 'DUP-1', name: 'Two' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_RESOURCE');

    expect([200, 204]).toContain((await ias.delete(`${F}/customers/${first.body.data.id}`)).status);
    expect((await ias.get(`${F}/customers/${first.body.data.id}`)).status).toBe(404);
    expect((await ias.post(`${F}/customers`, { code: 'DUP-1', name: 'Three' })).status).toBe(201);
  });

  it('accepts money in rupees and returns rupees (stored as paise)', async () => {
    const p = await ias.post(`${F}/products`, { name: 'Paise Test', code: 'PZ-1', sellingPrice: 10.1, buyingPrice: 0.07 });
    expect(p.status).toBe(201);
    expect(p.body.data.sellingPrice).toBe(10.1);
    expect(p.body.data.buyingPrice).toBe(0.07);
  });

  it('validates list query params and paginates', async () => {
    const res = await ias.get(`${F}/products?page=1&pageSize=2`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ page: 1, pageSize: 2 });
    expect(res.body.meta.total).toBeGreaterThanOrEqual(2);
  });
});
