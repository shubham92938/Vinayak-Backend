import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, http, API, login, clearTokenCache, SVA } from '../helpers/api.js';
import { importRealFirm } from '../../seed/real-firm.js';

describeDb('real firm import', () => {
  useTestDatabase();
  const EMAIL = 'owner.test@example.com';
  const PASSWORD = 'Str0ng-test-pass';
  let owner: ReturnType<typeof as>;
  const F = `/firms/${SVA}`;

  beforeAll(async () => {
    const summary = await importRealFirm({ email: EMAIL, password: PASSWORD, name: 'Owner' });
    expect(summary.violations).toEqual([]);
    expect(summary.counts.Firm).toBe(1);
    expect(summary.counts.User).toBe(1);
    clearTokenCache();
    owner = as(await login(EMAIL, PASSWORD));
  });

  it('removes the demo firms and users', async () => {
    const res = await http().post(`${API}/auth/login`).send({ email: 'admin@vinayak.dev', password: 'demo123' });
    expect(res.status).toBe(401);
    const me = await owner.get('/me/firms');
    expect(me.body.data.map((f: any) => f.id)).toEqual([SVA]);
  });

  it('serves the imported masters and balances through the API', async () => {
    const products = await owner.get(`${F}/products?pageSize=200`);
    expect(products.body.meta.total).toBe(90);
    const summary = (await owner.get(`${F}/dashboard/summary`)).body.data;
    expect(summary.receivable).toBe(1410903);
    expect(summary.payable).toBe(3085065);
    expect(summary.purchaseTotal).toBe(3085065);
    expect(summary.salesTotal).toBe(1471303);
    const accounts = (await owner.get(`${F}/accounts`)).body.data;
    expect(accounts.map((a: any) => a.currentBalance).sort((a: number, b: number) => a - b)).toEqual([18820, 74655]);
  });

  it('accepts new sales on top of the imported data', async () => {
    const res = await owner.post(`${F}/sales`, { customerId: 'sva-cust-003', items: [{ productId: 'sva-prod-001', quantity: 2 }] });
    expect(res.status).toBe(201);
    expect(res.body.data.number).toMatch(/^INV\//);
    expect((await owner.get(`${F}/products/sva-prod-001`)).body.data.quantity).toBe(14);
  });

  it('rejects a weak password at import time', async () => {
    await expect(importRealFirm({ email: 'x@example.com', password: '123' })).rejects.toThrow(/at least 6/);
  });
});
