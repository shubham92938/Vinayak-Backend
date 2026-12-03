import { describe, it, expect } from 'vitest';
import { TtlCache } from '../../common/cache/ttl-cache.js';
import { needsRehash, SALT_ROUNDS } from '../../modules/auth/services/password.service.js';

describe('TtlCache', () => {
  it('returns values until they expire', () => {
    let now = 1_000;
    const cache = new TtlCache<string, number>(100, 10, () => now);
    cache.set('a', 1);
    expect(cache.get('a')).toBe(1);
    now += 99;
    expect(cache.get('a')).toBe(1);
    now += 1;
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  it('is a no-op when the TTL is 0', () => {
    const cache = new TtlCache<string, number>(0);
    cache.set('a', 1);
    expect(cache.enabled).toBe(false);
    expect(cache.get('a')).toBeUndefined();
  });

  it('drops the oldest entry when full and supports delete/clear/setTtl', () => {
    const cache = new TtlCache<string, number>(1_000, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
    cache.delete('c');
    expect(cache.get('c')).toBeUndefined();
    cache.clear();
    expect(cache.size).toBe(0);
    cache.set('x', 9);
    cache.setTtl(0);
    expect(cache.size).toBe(0);
    expect(cache.get('x')).toBeUndefined();
  });
});

describe('password re-hash detection', () => {
  it('flags hashes made with a different bcrypt cost', () => {
    const other = SALT_ROUNDS === 12 ? 10 : 12;
    const fake = (cost: number) => `$2a$${String(cost).padStart(2, '0')}$${'a'.repeat(53)}`;
    expect(needsRehash(fake(other))).toBe(true);
    expect(needsRehash(fake(SALT_ROUNDS))).toBe(false);
    expect(needsRehash(null)).toBe(false);
    expect(needsRehash('not-a-bcrypt-hash')).toBe(false);
  });
});
