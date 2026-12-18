// In-memory cache, so repeat queries don't hit the source again.

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

/** Runs `load` once per key every `ttlMs`. Failures aren't cached. */
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { expires: Date.now() + ttlMs, value });
  value.catch(() => cache.delete(key));
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  return value;
}
