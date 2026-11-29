import request from 'supertest';
import app from '../../app.js';

export const API = '/api/v1';
export const SVA = 'shree-vinayak-agency';
export const IAS = 'indore-agro-supplies';
export const MIT = 'malwa-irrigation-traders';

export const USERS = {
  superAdmin: 'admin@vinayak.dev',
  iasAdmin: 'ias.admin@vinayak.dev',
  mitManager: 'mit.manager@vinayak.dev',
} as const;

export const http = () => request(app);

const tokenCache = new Map<string, string>();

/** Log in and return an access token (cached per email within a test file). */
export async function login(email: string, password = 'demo123'): Promise<string> {
  const key = `${email}:${password}`;
  const cached = tokenCache.get(key);
  if (cached) return cached;
  const res = await http().post(`${API}/auth/login`).send({ email, password });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  tokenCache.set(key, res.body.data.accessToken);
  return res.body.data.accessToken;
}

export function clearTokenCache() {
  tokenCache.clear();
}

/** Authenticated request helpers bound to a token. */
export function as(token: string) {
  const auth = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
  return {
    get: (url: string) => auth(http().get(`${API}${url}`)),
    post: (url: string, body?: object) => auth(http().post(`${API}${url}`)).send(body ?? {}),
    patch: (url: string, body?: object) => auth(http().patch(`${API}${url}`)).send(body ?? {}),
    delete: (url: string) => auth(http().delete(`${API}${url}`)),
    upload: (url: string, field: string, buffer: Buffer, filename: string, contentType: string) =>
      auth(http().post(`${API}${url}`)).attach(field, buffer, { filename, contentType }),
  };
}
