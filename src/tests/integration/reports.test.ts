import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, login, USERS, SVA, IAS } from '../helpers/api.js';

describeDb('reports, dashboard, exports, notifications', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  let ias: ReturnType<typeof as>;

  beforeAll(async () => {
    sa = as(await login(USERS.superAdmin));
    ias = as(await login(USERS.iasAdmin));
  });

  it.each(['sales', 'purchases', 'expenses', 'inventory', 'customers', 'profit-loss'])('GET /reports/%s', async (r) => {
    const res = await sa.get(`/firms/${SVA}/reports/${r}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it.each(['summary', 'sales-chart', 'inventory-alerts', 'pending-orders', 'recent-transactions'])('GET /dashboard/%s', async (r) => {
    const res = await sa.get(`/firms/${SVA}/dashboard/${r}`);
    expect(res.status).toBe(200);
  });

  it('inventory alerts include the seeded low-stock product', async () => {
    const res = await sa.get(`/firms/${SVA}/dashboard/inventory-alerts`);
    expect(JSON.stringify(res.body.data)).toContain('Imidacloprid');
  });

  it.each(['sales', 'purchases', 'products', 'customers', 'transactions'])('CSV export %s is firm-scoped', async (r) => {
    const res = await ias.get(`/firms/${IAS}/exports/${r}.csv`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).not.toMatch(/sva-|SVA-|Shree Vinayak/);
  });

  it('CSV export neutralises spreadsheet formulas', async () => {
    await ias.post(`/firms/${IAS}/customers`, { code: 'CSV-1', name: '=HYPERLINK("http://evil")' });
    const res = await ias.get(`/firms/${IAS}/exports/customers.csv`);
    expect(res.text).not.toMatch(/(^|,)"?=HYPERLINK/m);
  });

  it('balance and profit-loss endpoints respond', async () => {
    expect((await sa.get(`/firms/${SVA}/balance`)).status).toBe(200);
    expect((await sa.get(`/firms/${SVA}/profit-loss`)).status).toBe(200);
    expect((await sa.get(`/firms/${SVA}/transactions?pageSize=5`)).body.data.length).toBeLessThanOrEqual(5);
  });

  it('notifications are listed per user and firm, with an unread count', async () => {
    const res = await ias.get(`/firms/${IAS}/notifications`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.notifications)).toBe(true);
    expect(res.body.data.unread).toBeTypeOf('number');
    const iasIds = new Set(res.body.data.notifications.map((n: any) => n.id));
    const sva = await sa.get(`/firms/${SVA}/notifications`);
    expect(sva.body.data.notifications.some((n: any) => iasIds.has(n.id))).toBe(false);
  });
});
