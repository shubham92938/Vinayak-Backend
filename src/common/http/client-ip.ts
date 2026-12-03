import type { Request } from 'express';
import { env } from '../../config/env.js';

const IP_RE = /^[0-9A-Fa-f:.]{3,45}$/;

/**
 * The visitor's real IP, used as the rate-limit key.
 *
 * On Render every request reaches the app through Render's internal load balancer, so with
 * `trust proxy = 1` Express reports the balancer's address and all users would share one
 * rate-limit bucket. Render's edge (Cloudflare) sets `CF-Connecting-IP` / `True-Client-IP`
 * to the real client and overwrites any value the client sends, so behind the proxy
 * (TRUST_PROXY=true) those headers win. Without a trusted proxy they are ignored, because
 * anyone could forge them.
 */
export function clientIp(req: Request, trustProxy: boolean = env.TRUST_PROXY === 'true'): string {
  if (trustProxy) {
    for (const name of ['cf-connecting-ip', 'true-client-ip']) {
      const raw = req.headers[name];
      const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
      if (value && IP_RE.test(value)) return value;
    }
  }
  return req.ip ?? req.socket?.remoteAddress ?? 'unknown';
}
