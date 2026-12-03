import { it, expect, beforeAll, afterAll } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { as, http, API, login, USERS, IAS, MIT } from '../helpers/api.js';
import { userAuthCache } from '../../modules/users/auth-cache.js';
import { firmCache } from '../../modules/firms/firm-cache.js';
import { UserModel } from '../../modules/users/user.model.js';
import { hashPassword } from '../../modules/auth/services/password.service.js';
import bcrypt from 'bcryptjs';

// The caches are off in tests by default; this suite switches them on and proves that
// security-relevant changes still take effect immediately.
describeDb('request caches (user auth context, firm lookup)', () => {
  useTestDatabase();
  let sa: ReturnType<typeof as>;
  let mit: ReturnType<typeof as>;

  beforeAll(async () => {
    userAuthCache.setTtl(30_000);
    firmCache.setTtl(60_000);
    sa = as(await login(USERS.superAdmin));
    mit = as(await login(USERS.mitManager));
  });

  afterAll(() => {
    userAuthCache.setTtl(0);
    firmCache.setTtl(0);
  });

  it('caches the user and firm after a request', async () => {
    expect((await mit.get(`/firms/${MIT}/products`)).status).toBe(200);
    expect(userAuthCache.size).toBeGreaterThan(0);
    expect(firmCache.size).toBeGreaterThan(0);
  });

  it('clears the firm cache when a firm changes', async () => {
    expect((await sa.get(`/firms/${IAS}/products`)).status).toBe(200);
    expect(firmCache.size).toBeGreaterThan(0);
    expect((await sa.patch(`/firms/${IAS}`, { phone: '9000000000' })).status).toBe(200);
    expect(firmCache.size).toBe(0);
  });

  it('applies a permission change on the very next request', async () => {
    expect((await mit.get(`/firms/${MIT}/products`)).status).toBe(200);
    const res = await sa.patch(`/firms/${MIT}/users/user-03/permissions`, { permissions: ['Dashboard:view:all'] });
    expect(res.status).toBe(200);
    expect((await mit.get(`/firms/${MIT}/products`)).status).toBe(403);
  });

  it('locks out a suspended user immediately', async () => {
    expect((await mit.get('/me/firms')).status).toBe(200);
    expect((await sa.patch(`/firms/${MIT}/users/user-03/status`, { status: 'suspended' })).status).toBe(200);
    const res = await mit.get('/me/firms');
    expect(res.status).toBe(401);
  });

  it('upgrades an old-cost password hash on login', async () => {
    const email = 'ias.admin@vinayak.dev';
    await UserModel.updateOne({ email }, { $set: { passwordHash: bcrypt.hashSync('demo123', 5) } });
    const res = await http().post(`${API}/auth/login`).send({ email, password: 'demo123' });
    expect(res.status).toBe(200);
    const user = await UserModel.findOne({ email }).select('+passwordHash');
    const expected = bcrypt.getRounds(await hashPassword('x'));
    expect(bcrypt.getRounds(user!.passwordHash)).toBe(expected);
  });
});
