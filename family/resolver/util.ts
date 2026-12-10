import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const FAMILY = resolve(REPO, "family");
export const WORK = resolve(FAMILY, "work");
export const RESOLVER = resolve(FAMILY, "resolver");
/**
 * Where a run writes resolved.sql, the report, the queue and the merge log.
 * RESOLVER_OUT_DIR redirects them (for experiments that must not disturb the
 * live adjudication queue); inputs and decisions are still read from WORK.
 */
export const OUT = process.env.RESOLVER_OUT_DIR ? resolve(process.env.RESOLVER_OUT_DIR) : WORK;

const B32 = "abcdefghijklmnopqrstuvwxyz234567";

/** Lowercase RFC 4648 base32 of the first `chars` * 5 bits of sha256(input). */
export function hash32(input: string, chars = 16): string {
  const bytes = createHash("sha256").update(input).digest();
  let out = "";
  let bits = 0;
  let value = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5 && out.length < chars) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
    value &= (1 << bits) - 1;
    if (out.length >= chars) break;
  }
  return out;
}

const DAY = 86_400_000;

/** Day number range [lo, hi] for YYYY, YYYY-MM or YYYY-MM-DD; null if unparseable. */
export function dayRange(d: string | null | undefined): [number, number] | null {
  if (!d) return null;
  const m = d.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/);
  if (!m) return null;
  const y = +m[1];
  if (y < 1800 || y > 2100) return null;
  if (m[3]) {
    const t = Date.UTC(y, +m[2] - 1, +m[3]) / DAY;
    return Number.isFinite(t) ? [t, t] : null;
  }
  if (m[2]) return [Date.UTC(y, +m[2] - 1, 1) / DAY, Date.UTC(y, +m[2], 1) / DAY - 1];
  return [Date.UTC(y, 0, 1) / DAY, Date.UTC(y + 1, 0, 1) / DAY - 1];
}

export function dayToIso(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

export function yearOf(d: string | null | undefined): number | null {
  const m = d?.match(/^(\d{4})/);
  return m ? +m[1] : null;
}

export const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
export const round2 = (x: number) => Math.round(x * 100) / 100;

/** Deterministic PRNG (mulberry32) for reproducible report samples. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sample<T>(items: T[], n: number, seed: number): T[] {
  const r = rng(seed);
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}
