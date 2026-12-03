/** HTTP-level checks that need no database. */
import { describe, it, expect } from 'vitest';
import { http, API, SVA } from '../helpers/api.js';

describe('app smoke (no database)', () => {
  it('serves /health with the standard envelope', async () => {
    const res = await http().get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: { status: 'ok' } });
    expect((await http().get(`${API}/health`)).status).toBe(200);
  });

  it('answers the bare API address with a friendly status instead of a 404', async () => {
    const res = await http().get('/');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, data: { name: 'Vinayak ERP API', status: 'ok', health: '/health' } });
    expect((await http().head('/')).status).toBe(200);
    expect((await http().get('/favicon.ico')).status).toBe(204);
  });

  it('sets security headers and echoes a valid request id', async () => {
    const res = await http().get('/health').set('X-Request-Id', 'abc-123_test');
    expect(res.headers['x-request-id']).toBe('abc-123_test');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('replaces malformed request ids', async () => {
    const res = await http().get('/health').set('X-Request-Id', 'bad id <script>alert(1)</script>');
    expect(res.headers['x-request-id']).not.toContain('<script>');
  });

  it('requires authentication on firm routes', async () => {
    const res = await http().get(`${API}/firms/${SVA}/products`);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ success: false, error: { code: 'AUTHENTICATION_REQUIRED' } });
  });

  it('rejects forged tokens', async () => {
    const res = await http().get(`${API}/firms/${SVA}/products`).set('Authorization', 'Bearer not.a.jwt');
    expect(res.status).toBe(401);
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await http().get(`${API}/definitely-not-a-route`);
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('allows only configured CORS origins', async () => {
    const okRes = await http().get('/health').set('Origin', 'http://localhost:5173');
    expect(okRes.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const bad = await http().get('/health').set('Origin', 'http://localhost:517');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('validates login payloads before touching the database', async () => {
    const res = await http().post(`${API}/auth/login`).send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
