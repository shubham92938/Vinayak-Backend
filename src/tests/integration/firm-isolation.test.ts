import { it, expect, beforeAll } from 'vitest';
import sharp from 'sharp';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { memoryStorage } from '../helpers/storage.js';
import { as, login, USERS, SVA, IAS, MIT } from '../helpers/api.js';

describeDb('firm isolation & permissions', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  let ias: ReturnType<typeof as>;
  let mit: ReturnType<typeof as>;

  beforeAll(async () => {
    sa = as(await login(USERS.superAdmin));
    ias = as(await login(USERS.iasAdmin));
    mit = as(await login(USERS.mitManager));
  });

  it('lists only accessible firms', async () => {
    const res = await ias.get('/me/firms');
    expect(res.status).toBe(200);
    expect(res.body.data.map((f: any) => f.id)).toEqual([IAS]);
    expect((await sa.get('/me/firms')).body.data).toHaveLength(3);
  });

  it('blocks access to another firm with FIRM_ACCESS_DENIED', async () => {
    for (const path of ['/products', '/customers', '/sales', '/transactions', '/dashboard/summary', '/reports/sales']) {
      const res = await ias.get(`/firms/${SVA}${path}`);
      expect(res.status, path).toBe(403);
      expect(res.body.error.code).toBe('FIRM_ACCESS_DENIED');
    }
  });

  it('never returns another firm\'s records, even by id', async () => {
    const list = await ias.get(`/firms/${IAS}/products?pageSize=100`);
    expect(list.status).toBe(200);
    expect(list.body.data.length).toBeGreaterThan(0);
    expect(list.body.data.every((p: any) => p.firmId === IAS)).toBe(true);
    expect(list.body.data[0].id).toBeTypeOf('string');
    expect(list.body.data[0]._id).toBeUndefined();

    expect((await ias.get(`/firms/${IAS}/products/sva-prod-01`)).status).toBe(404);
    expect((await ias.patch(`/firms/${IAS}/products/sva-prod-01`, { name: 'hacked' })).status).toBe(404);
    expect((await ias.delete(`/firms/${IAS}/customers/sva-cust-01`)).status).toBe(404);
  });

  it('ignores firmId in request bodies', async () => {
    const res = await ias.post(`/firms/${IAS}/customers`, { code: 'IAS-X01', name: 'Body Firm Test', firmId: SVA });
    expect(res.status).toBe(201);
    expect(res.body.data.firmId).toBe(IAS);
  });

  it('rejects cross-firm references inside documents', async () => {
    const sale = await ias.post(`/firms/${IAS}/sales`, { customerId: 'sva-cust-01', items: [{ productId: 'ias-prod-01', quantity: 1 }] });
    expect(sale.status).toBe(404);
    const sale2 = await ias.post(`/firms/${IAS}/sales`, { customerId: 'ias-cust-01', items: [{ productId: 'sva-prod-01', quantity: 1 }] });
    expect(sale2.status).toBe(404);
    const pay = await ias.post(`/firms/${IAS}/payments-in`, { customerId: 'ias-cust-01', accountId: 'sva-acc-01', amount: 10 });
    expect(pay.status).toBe(404);
  });

  it('enforces module permissions by role', async () => {
    const users = await mit.get(`/firms/${MIT}/users`); // manager has no Users & Permissions access
    expect(users.status).toBe(403);
    expect(users.body.error.code).toBe('FORBIDDEN');
    expect((await mit.get(`/firms/${MIT}/products`)).status).toBe(200);
  });

  it('global search is firm-scoped', async () => {
    const res = await ias.get(`/search?q=Urea&firmId=${SVA}`);
    expect([403, 200]).toContain(res.status);
    if (res.status === 200) {
      const all = JSON.stringify(res.body.data);
      expect(all).not.toContain('sva-');
    }
  });

  // ---- users API guards ----
  it('firm admin cannot create a super admin or grant other firms', async () => {
    const r1 = await ias.post(`/firms/${IAS}/users`, { name: 'X', email: 'x1@vinayak.dev', password: 'secret123', role: 'super_admin' });
    expect(r1.status).toBe(403);
    const r2 = await ias.post(`/firms/${IAS}/users`, { name: 'X', email: 'x2@vinayak.dev', password: 'secret123', role: 'sales_staff', firmAccessIds: [SVA] });
    expect(r2.status).toBe(403);
    const r3 = await ias.post(`/firms/${IAS}/users`, { name: 'X', email: 'x3@vinayak.dev', password: 'secret123', role: 'sales_staff', firmAccessIds: ['*'] });
    expect(r3.status).toBe(403);
  });

  it('firm admin can create staff in their own firm', async () => {
    const res = await ias.post(`/firms/${IAS}/users`, { name: 'Staff', email: 'staff@ias.dev', password: 'secret123', role: 'sales_staff' });
    expect(res.status).toBe(201);
    expect(res.body.data.firmAccessIds).toEqual([IAS]);
    expect(res.body.data.passwordHash).toBeUndefined();
  });

  it('users outside the firm are invisible; super admins are protected', async () => {
    expect((await ias.get(`/firms/${IAS}/users/user-03`)).status).toBe(404);
    expect((await ias.patch(`/firms/${IAS}/users/user-03`, { name: 'x' })).status).toBe(404);
    expect((await ias.patch(`/firms/${IAS}/users/user-01/status`, { status: 'suspended' })).status).toBe(403);
    expect((await ias.delete(`/firms/${IAS}/users/user-01`)).status).toBe(403);
  });

  it('users cannot change their own role, status or permissions', async () => {
    expect((await ias.patch(`/firms/${IAS}/users/user-02`, { role: 'super_admin' })).status).toBe(403);
    expect((await ias.patch(`/firms/${IAS}/users/user-02/status`, { status: 'inactive' })).status).toBe(403);
    expect((await ias.patch(`/firms/${IAS}/users/user-02/permissions`, { permissions: ['Sales:delete:all'] })).status).toBe(403);
  });

  it('rejects unknown permission strings', async () => {
    const created = await ias.post(`/firms/${IAS}/users`, { name: 'P', email: 'perm@ias.dev', password: 'secret123', role: 'viewer' });
    const res = await ias.patch(`/firms/${IAS}/users/${created.body.data.id}/permissions`, { permissions: ['Nuclear:launch:all'] });
    expect(res.status).toBe(400);
  });

  // ---- uploads (Firebase mocked) ----
  it('uploads a product image to storage and stores only metadata', async () => {
    memoryStorage.reset();
    const png = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#2a7' } }).png().toBuffer();
    const res = await sa.upload(`/firms/${SVA}/products/sva-prod-01/image`, 'file', png, 'urea.png', 'image/png');
    expect(res.status).toBe(200);
    const image = res.body.data.image;
    expect(image.storagePath).toMatch(new RegExp(`^firms/${SVA}/`));
    expect(image.url).toMatch(/^https:\/\/storage\.test\//);
    expect(memoryStorage.files.has(image.storagePath)).toBe(true);
  });

  it('rejects files whose content does not match the declared type', async () => {
    const res = await sa.upload(`/firms/${SVA}/products/sva-prod-01/image`, 'file', Buffer.from('MZ fake exe'), 'x.png', 'image/png');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('FILE_INVALID');
  });

  it('returns 502 when storage is down, without corrupting the product', async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#000' } }).png().toBuffer();
    memoryStorage.failNextUpload = true;
    const res = await sa.upload(`/firms/${SVA}/products/sva-prod-02/image`, 'file', png, 'dap.png', 'image/png');
    expect(res.status).toBe(502);
    const product = await sa.get(`/firms/${SVA}/products/sva-prod-02`);
    expect(product.body.data.image ?? null).toBeNull();
  });

  it('cannot upload an avatar for a user of another firm', async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer();
    const res = await ias.upload(`/firms/${IAS}/users/user-03/avatar`, 'file', png, 'a.png', 'image/png');
    expect(res.status).toBe(404);
  });
});
