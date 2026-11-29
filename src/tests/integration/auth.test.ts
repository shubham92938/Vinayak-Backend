import { it, expect } from 'vitest';
import { useTestDatabase, describeDb } from '../helpers/db.js';
import { http, API, USERS, as, SVA } from '../helpers/api.js';

const refreshCookie = (res: any): string | undefined =>
  ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('vinayak_refresh='))?.split(';')[0];

describeDb('auth', () => {
  useTestDatabase();

  it('logs in with seed credentials and sets an HttpOnly refresh cookie', async () => {
    const res = await http().post(`${API}/auth/login`).send({ email: USERS.superAdmin, password: 'demo123' });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTypeOf('string');
    expect(res.body.data.refreshToken).toBeUndefined(); // never in the body
    expect(res.body.data.user).toMatchObject({ id: 'user-01', role: 'super_admin' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.accessibleFirms).toHaveLength(3);
    const raw = ([] as string[]).concat(res.headers['set-cookie']).find((c) => c.startsWith('vinayak_refresh='))!;
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/api\/v1\/auth/);
  });

  it('rejects bad credentials with the same error for unknown users', async () => {
    const wrongPw = await http().post(`${API}/auth/login`).send({ email: USERS.superAdmin, password: 'nope-nope' });
    const noUser = await http().post(`${API}/auth/login`).send({ email: 'ghost@vinayak.dev', password: 'nope-nope' });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPw.body.error).toEqual(noUser.body.error);
  });

  it('rotates refresh tokens and revokes every session on reuse', async () => {
    const login = await http().post(`${API}/auth/login`).send({ email: USERS.iasAdmin, password: 'demo123' });
    const first = refreshCookie(login)!;

    const r1 = await http().post(`${API}/auth/refresh`).set('Cookie', first);
    expect(r1.status).toBe(200);
    const second = refreshCookie(r1)!;
    expect(second).not.toBe(first);

    // Replaying the rotated token is treated as theft.
    const replay = await http().post(`${API}/auth/refresh`).set('Cookie', first);
    expect(replay.status).toBe(401);

    // ...which also kills the legitimately rotated token.
    const after = await http().post(`${API}/auth/refresh`).set('Cookie', second);
    expect(after.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    const login = await http().post(`${API}/auth/login`).send({ email: USERS.mitManager, password: 'demo123' });
    const cookie = refreshCookie(login)!;
    expect((await http().post(`${API}/auth/logout`).set('Cookie', cookie)).status).toBe(200);
    expect((await http().post(`${API}/auth/refresh`).set('Cookie', cookie)).status).toBe(401);
  });

  it('self-registration creates a viewer with no firm access and ignores role/firm fields', async () => {
    const res = await http()
      .post(`${API}/auth/register`)
      .send({ name: 'Eve', email: 'eve@example.com', password: 'secret123', role: 'super_admin', firmId: SVA, firmAccessIds: ['*'] });
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('viewer');
    expect(res.body.data.user.firmAccessIds ?? []).not.toContain('*');
    expect(res.body.data.refreshToken).toBeUndefined();
    const denied = await as(res.body.data.accessToken).get(`/firms/${SVA}/products`);
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('FIRM_ACCESS_DENIED');
  });

  it('rejects duplicate registration', async () => {
    const res = await http().post(`${API}/auth/register`).send({ name: 'Dup', email: USERS.superAdmin, password: 'secret123' });
    expect(res.status).toBe(409);
  });

  it('password change invalidates existing access and refresh tokens', async () => {
    await http().post(`${API}/auth/register`).send({ name: 'Pat', email: 'pat@example.com', password: 'oldpass123' });
    const login = await http().post(`${API}/auth/login`).send({ email: 'pat@example.com', password: 'oldpass123' });
    const token = login.body.data.accessToken;
    const cookie = refreshCookie(login)!;

    // iat has 1s resolution; make sure the change is strictly later.
    await new Promise((r) => setTimeout(r, 1100));
    const change = await as(token).post('/auth/change-password', { currentPassword: 'oldpass123', newPassword: 'newpass456' });
    expect(change.status).toBe(200);

    expect((await as(token).get('/auth/me')).status).toBe(401);
    expect((await http().post(`${API}/auth/refresh`).set('Cookie', cookie)).status).toBe(401);
    expect((await http().post(`${API}/auth/login`).send({ email: 'pat@example.com', password: 'newpass456' })).status).toBe(200);
  });

  it('password reset flow works and the token is single-use', async () => {
    const forgot = await http().post(`${API}/auth/forgot-password`).send({ email: USERS.mitManager });
    expect(forgot.status).toBe(200);
    const resetToken = forgot.body.data.resetToken; // only exposed outside production
    expect(resetToken).toBeTypeOf('string');
    const reset = await http().post(`${API}/auth/reset-password`).send({ token: resetToken, password: 'demo12345' });
    expect(reset.status).toBe(200);
    const again = await http().post(`${API}/auth/reset-password`).send({ token: resetToken, password: 'demo99999' });
    expect(again.status).toBeGreaterThanOrEqual(400);
    expect((await http().post(`${API}/auth/login`).send({ email: USERS.mitManager, password: 'demo12345' })).status).toBe(200);
  });

  it('forgot-password does not reveal whether an account exists', async () => {
    const res = await http().post(`${API}/auth/forgot-password`).send({ email: 'nobody@nowhere.dev' });
    expect(res.status).toBe(200);
    expect(res.body.data.resetToken).toBeUndefined();
  });
});
