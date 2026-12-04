/**
 * Tiny in-process cache with a per-entry time-to-live.
 *
 * Used to skip repeated MongoDB round trips for data read on every request (the signed-in
 * user, the active firm). A TTL of 0 disables the cache. Entries are cleared explicitly
 * when the underlying documents change (see the model hooks), and the TTL bounds staleness
 * for writes that bypass Mongoose or happen in another process.
 */
export class TtlCache<K, V> {
  private readonly entries = new Map<K, { value: V; expiresAt: number }>();

  constructor(
    private ttlMs: number,
    private readonly maxEntries = 1000,
    private readonly now: () => number = Date.now,
  ) {}

  /** Change the TTL (0 disables and empties the cache). Mainly for tests. */
  setTtl(ttlMs: number): void {
    this.ttlMs = ttlMs;
    if (ttlMs <= 0) this.entries.clear();
  }

  get enabled(): boolean {
    return this.ttlMs > 0;
  }

  get(key: K): V | undefined {
    if (!this.enabled) return undefined;
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: K, value: V): void {
    if (!this.enabled) return;
    if (this.entries.size >= this.maxEntries && !this.entries.has(key)) {
      // Drop the oldest entry (Map keeps insertion order).
      const oldest = this.entries.keys().next();
      if (!oldest.done) this.entries.delete(oldest.value);
    }
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
  }

  delete(key: K): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

/** Mongoose operations after which a cache built from that model must be cleared. */
export const WRITE_HOOKS = [
  'save',
  'updateOne',
  'updateMany',
  'findOneAndUpdate',
  'findOneAndReplace',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'findOneAndDelete',
] as const;
