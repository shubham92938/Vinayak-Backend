import { describe, it, expect } from 'vitest';
import type { Request } from 'express';
import { clientIp } from '../../common/http/client-ip.js';

const req = (headers: Record<string, string | string[]>, ip = '10.26.252.59') =>
  ({ headers, ip, socket: { remoteAddress: '127.0.0.1' } }) as unknown as Request;

describe('clientIp (rate-limit key)', () => {
  it('uses the edge-provided client IP behind a trusted proxy (Render)', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '106.202.70.22', 'true-client-ip': '1.1.1.1' }), true)).toBe('106.202.70.22');
    expect(clientIp(req({ 'true-client-ip': '2401:4900:1c3a::1' }), true)).toBe('2401:4900:1c3a::1');
  });

  it('gives different visitors different keys even when they share the load balancer address', () => {
    const a = clientIp(req({ 'cf-connecting-ip': '106.202.70.22' }), true);
    const b = clientIp(req({ 'cf-connecting-ip': '49.36.10.5' }), true);
    expect(a).not.toBe(b);
  });

  it('ignores forgeable headers when no proxy is trusted', () => {
    expect(clientIp(req({ 'cf-connecting-ip': '9.9.9.9' }, '203.0.113.7'), false)).toBe('203.0.113.7');
  });

  it('rejects malformed header values and falls back to req.ip', () => {
    expect(clientIp(req({ 'cf-connecting-ip': 'not an ip <script>' }), true)).toBe('10.26.252.59');
    expect(clientIp(req({}), true)).toBe('10.26.252.59');
  });
});
