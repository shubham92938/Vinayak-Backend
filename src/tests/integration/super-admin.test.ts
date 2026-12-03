import { it, expect, beforeAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, http, API, login, clearTokenCache, SVA } from '../helpers/api.js';
import { importRealFirm } from '../../seed/real-firm.js';
import { upsertSuperAdmin } from '../../seed/super-admin.js';

describeDb('platform super admin (no firm)', () => {
  useTestDatabase();
  const OWNER = 'owner.test@example.com';
  const OWNER_PW = 'Str0ng-test-pass';
  const ADMIN = 'platform.admin@example.com';
  const ADMIN_PW = 'Adm1n-test-pass';
  let owner: ReturnType<typeof as>;
  let admin: ReturnType<typeof as>;
  let otherFirmId: string;

  beforeAll(async () => {
    await importRealFirm({ email: OWNER, password: OWNER_PW, name: 'Owner' });
    const result = await upsertSuperAdmin({ email: ADMIN, password: ADMIN_PW, name: 'Platform Admin' });
    expect(result.created).toBe(true);
    clearTokenCache();
    owner = as(await login(OWNER, OWNER_PW));
    admin = as(await login(ADMIN, ADMIN_PW));
  });

  it('has no firm of its own but sees every firm', async () => {
    const res = await http().post(`${API}/auth/login`).send({ email: ADMIN, password: ADMIN_PW });
    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('super_admin');
    expect(res.body.data.user.firmId ?? null).toBeNull();

    const created = await admin.post('/firms', { name: 'Second Test Firm', code: 'STF' });
    expect(created.status).toBe(201);
    otherFirmId = created.body.data.id;

    const adminFirms = (await admin.get('/me/firms')).body.data.map((f: any) => f.id).sort();
    expect(adminFirms).toEqual([SVA, otherFirmId].sort());
    expect((await admin.get(`/firms/${SVA}/products?pageSize=1`)).body.meta.total).toBe(90);
  });

  it('does not widen the firm admin login', async () => {
    const ownerFirms = (await owner.get('/me/firms')).body.data.map((f: any) => f.id);
    expect(ownerFirms).toEqual([SVA]);
    const denied = await owner.get(`/firms/${otherFirmId}/products`);
    expect(denied.status).toBe(403);
    expect((await owner.post('/firms', { name: 'Owner Made Firm', code: 'OMF' })).status).toBe(403);
  });

  it('refuses to promote an existing firm user', async () => {
    await expect(upsertSuperAdmin({ email: OWNER, password: 'whatever123' })).rejects.toThrow(/already a firm_admin/);
    const ownerLogin = await http().post(`${API}/auth/login`).send({ email: OWNER, password: OWNER_PW });
    expect(ownerLogin.body.data.user.role).toBe('firm_admin');
  });

  it('re-running resets the password without touching firm data', async () => {
    const again = await upsertSuperAdmin({ email: ADMIN.toUpperCase(), password: 'N3w-admin-pass' });
    expect(again.created).toBe(false);
    expect((await http().post(`${API}/auth/login`).send({ email: ADMIN, password: ADMIN_PW })).status).toBe(401);
    expect((await http().post(`${API}/auth/login`).send({ email: ADMIN, password: 'N3w-admin-pass' })).status).toBe(200);
    expect((await owner.get(`/firms/${SVA}/products?pageSize=1`)).body.meta.total).toBe(90);
  });

  it('validates input', async () => {
    await expect(upsertSuperAdmin({ email: 'not-an-email', password: 'secret123' })).rejects.toThrow(/valid/);
    await expect(upsertSuperAdmin({ email: 'a@example.com', password: '123' })).rejects.toThrow(/at least 6/);
  });
});
