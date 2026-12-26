const STATUS_CACHE_TTL_MS = 5_000;

interface CacheEntry {
  expiresAt: number;
  body: string;
}

const statusCache = new WeakMap<D1Database, CacheEntry>();
const statusInflight = new WeakMap<D1Database, Promise<string>>();

export function getCachedStatus(db: D1Database, now: number): string | null {
  const entry = statusCache.get(db);
  return entry && entry.expiresAt > now ? entry.body : null;
}

export function setCachedStatus(db: D1Database, body: string): void {
  statusCache.set(db, { expiresAt: Date.now() + STATUS_CACHE_TTL_MS, body });
}

export function invalidateStatusCache(db: D1Database): void {
  statusCache.delete(db);
}

export function getStatusInflight(db: D1Database): Promise<string> | undefined {
  return statusInflight.get(db);
}

export function setStatusInflight(db: D1Database, promise: Promise<string>): void {
  statusInflight.set(db, promise);
}

export function clearStatusInflight(db: D1Database): void {
  statusInflight.delete(db);
}
