import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, login, USERS, SVA } from '../helpers/api.js';

describeDb('idempotency keys', () => {
  useTestDatabase();
  let token: string;
  const F = `/firms/${SVA}`;

  beforeAll(async () => {
    token = await login(USERS.superAdmin);
  });

  it('replays the original response for a repeated key', async () => {
    const body = { customerId: 'sva-cust-03', items: [{ productId: 'sva-prod-01', quantity: 1 }] };
    const a = await as(token).post(`${F}/sales`, body).set('Idempotency-Key', 'sale-key-1');
    const b = await as(token).post(`${F}/sales`, body).set('Idempotency-Key', 'sale-key-1');
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers['idempotent-replayed']).toBe('true');
    expect(b.body.data.id).toBe(a.body.data.id);

    const list = await as(token).get(`${F}/sales?pageSize=100`);
    expect(list.body.data.filter((s: any) => s.id === a.body.data.id)).toHaveLength(1);
  });

  it('rejects reusing a key with a different body (422)', async () => {
    await as(token).post(`${F}/customers`, { code: 'IK-1', name: 'A' }).set('Idempotency-Key', 'cust-key');
    const res = await as(token).post(`${F}/customers`, { code: 'IK-2', name: 'B' }).set('Idempotency-Key', 'cust-key');
    expect(res.status).toBe(422);
  });

  it('handles concurrent duplicates without double-processing', async () => {
    const body = { code: 'IK-RACE', name: 'Race' };
    const results = await Promise.all([1, 2, 3].map(() => as(token).post(`${F}/customers`, body).set('Idempotency-Key', 'race-key')));
    const created = results.filter((r) => r.status === 201 && r.headers['idempotent-replayed'] !== 'true');
    expect(created).toHaveLength(1);
    results.forEach((r) => expect([201, 409]).toContain(r.status));
  });

  it('does not cache failed requests', async () => {
    const bad = await as(token).post(`${F}/customers`, { name: 'no code' }).set('Idempotency-Key', 'fail-key');
    expect(bad.status).toBe(400);
    const good = await as(token).post(`${F}/customers`, { name: 'no code' }).set('Idempotency-Key', 'fail-key');
    expect(good.status).toBe(400);
    expect(good.headers['idempotent-replayed']).toBeUndefined();
  });

  it('keys are scoped per user', async () => {
    const other = await login(USERS.iasAdmin);
    const res = await as(other).post(`/firms/indore-agro-supplies/customers`, { code: 'IK-1', name: 'A' }).set('Idempotency-Key', 'cust-key');
    expect(res.status).toBe(201);
    expect(res.headers['idempotent-replayed']).toBeUndefined();
  });
});
