const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch with retries on network errors and 5xx responses (the funeral home
 * platforms 502 occasionally). */
export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  attempts = 3
): Promise<Response> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(1000 * 2 ** (i - 1) + Math.random() * 500);
    try {
      const res = await fetch(url, init);
      if (res.status >= 500 && i < attempts - 1) {
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      return res;
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`fetch failed after ${attempts} attempts: ${String(lastError)}`);
}
