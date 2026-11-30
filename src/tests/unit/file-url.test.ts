import { describe, it, expect } from 'vitest';
import { createFileToken, verifyFileToken, fileTokenExpiry, isSafeStoragePath, buildFileUrl } from '../../modules/uploads/file-url.js';

const PATH = 'firms/shree-vinayak-agency/products/sva-prod-01/0b6f1c2e-1111-4a5b-9c3d-123456789abc.webp';
const HOUR = 60 * 60 * 1000;

describe('signed file URLs', () => {
  it('round-trips a valid token', () => {
    const token = createFileToken(PATH);
    const v = verifyFileToken(token);
    expect(v).toMatchObject({ ok: true, storagePath: PATH });
    if (v.ok) expect(v.expiresAt).toBeGreaterThan(Date.now() + HOUR - 1000);
  });

  it('lives between 1 and 2 hours and is stable within the hour (cacheable)', () => {
    const now = Date.UTC(2026, 10, 29, 10, 15, 0);
    const exp = fileTokenExpiry(HOUR, now) * 1000;
    expect(exp - now).toBeGreaterThanOrEqual(HOUR);
    expect(exp - now).toBeLessThanOrEqual(2 * HOUR);
    expect(createFileToken(PATH, HOUR, now)).toBe(createFileToken(PATH, HOUR, now + 30 * 60_000));
    expect(createFileToken(PATH, HOUR, now)).not.toBe(createFileToken(PATH, HOUR, now + HOUR));
  });

  it('rejects expired tokens', () => {
    const old = createFileToken(PATH, HOUR, Date.now() - 3 * HOUR);
    expect(verifyFileToken(old)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects a tampered signature', () => {
    const token = createFileToken(PATH);
    const last = token.slice(-1);
    const tampered = token.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    expect(verifyFileToken(tampered)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('cannot be re-pointed at another file (path bound to the signature)', () => {
    const [, exp, sig] = createFileToken(PATH).split('.');
    const other = Buffer.from(PATH.replace('shree-vinayak-agency', 'indore-agro-supplies')).toString('base64url');
    expect(verifyFileToken(`${other}.${exp}.${sig}`)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('cannot extend its own expiry', () => {
    const [p, exp, sig] = createFileToken(PATH).split('.');
    expect(verifyFileToken(`${p}.${Number(exp) + 86_400}.${sig}`)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects malformed tokens', () => {
    for (const bad of ['', 'abc', 'a.b.c', `${'x'.repeat(10)}.123.${'y'.repeat(43)}`, createFileToken(PATH) + '.extra']) {
      expect(verifyFileToken(bad).ok, bad).toBe(false);
    }
  });

  it('refuses unsafe storage paths', () => {
    for (const p of ['../etc/passwd', '/abs/path', 'firms/a/../b', 'firms//x', 'a\\b', 'x\0y', '']) {
      expect(isSafeStoragePath(p), p).toBe(false);
      expect(() => createFileToken(p)).toThrow();
    }
    const traversal = Buffer.from('firms/a/../../secret').toString('base64url');
    expect(verifyFileToken(`${traversal}.9999999999.${'A'.repeat(43)}`)).toEqual({ ok: false, reason: 'malformed' });
  });

  it('builds URLs under the API prefix', () => {
    expect(buildFileUrl(PATH)).toMatch(/^(https?:\/\/[^/]+)?\/api\/v1\/files\/[A-Za-z0-9_-]+\.\d+\.[A-Za-z0-9_-]{43}$/);
  });
});
