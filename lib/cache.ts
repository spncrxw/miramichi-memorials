/** Tiny per-instance TTL memo for queries whose answers drift slowly
 * (archive stats, year lists). Saves database round trips on every render. */
export function memoTtl<T>(fn: () => Promise<T>, ttlMs: number): () => Promise<T> {
  let value: Promise<T> | null = null;
  let fetchedAt = 0;
  return () => {
    const now = Date.now();
    if (!value || now - fetchedAt > ttlMs) {
      fetchedAt = now;
      value = fn().catch((e) => {
        value = null; // don't cache failures
        throw e;
      });
    }
    return value;
  };
}
