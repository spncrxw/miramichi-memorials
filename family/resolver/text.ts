// Finding the words in a notice that carry a piece of evidence: name
// occurrences, relation keywords, and short quotes around them.
import type { Obit, PNode } from "./model";

/** Lowercase, accents stripped, one output char per input char (indexes line up). */
export function foldKeep(s: string): string {
  let out = "";
  for (const ch of s) {
    const d = ch.normalize("NFD")[0] ?? ch;
    const l = d.toLowerCase();
    out += l.length === ch.length ? l : ch.length === 1 ? (l[0] ?? " ") : ch;
  }
  return out.length === s.length ? out : s.toLowerCase();
}

const folded = new WeakMap<Obit, string>();
export function textOf(o: Obit): string {
  let t = folded.get(o);
  if (t === undefined) folded.set(o, (t = foldKeep(o.text)));
  return t;
}

const isWord = (c: string | undefined) => !!c && /[a-z0-9]/.test(c);

/** Word-boundary occurrences of `needle` (already folded) in `hay`. */
export function occurrences(hay: string, needle: string): number[] {
  const out: number[] = [];
  if (needle.length < 2) return out;
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) {
    if (!isWord(hay[i - 1]) && !isWord(hay[i + needle.length])) out.push(i);
  }
  return out;
}

/** The names a node is likely written under in its notice, most specific first. */
export function nameForms(n: PNode): string[] {
  const forms: string[] = [];
  const add = (x: string | null | undefined) => {
    const f = x ? foldKeep(x.trim()) : "";
    if (f.length >= 2 && !forms.includes(f)) forms.push(f);
  };
  add(n.givenToks[0]);
  for (const k of n.nicknames) add(k);
  for (const g of n.givenToks.slice(1)) add(g);
  if (!forms.length) add(n.surname);
  return forms;
}

export function nameHits(o: Obit, n: PNode): { pos: number; len: number }[] {
  const t = textOf(o);
  for (const f of nameForms(n)) {
    const hits = occurrences(t, f);
    if (hits.length) return hits.map((pos) => ({ pos, len: f.length }));
  }
  return [];
}

/** Stems of the relation words a notice uses for a node ("grandchildren" → "grandchild"). */
export function relationStems(n: PNode): string[] {
  const words = foldKeep(n.relationText ?? "").split(/[^a-z]+/).filter((w) => w.length >= 3 && !["the", "and", "late", "her", "his", "their", "step", "half"].includes(w));
  return [...new Set(words.map((w) => w.replace(/ren$/, "").replace(/s$/, "")))];
}

/** Position of the last relation keyword for n before `pos` (within `max` chars), or -1. */
function keywordBefore(t: string, stems: string[], pos: number, max: number): number {
  let best = -1;
  for (const s of stems) {
    const i = t.lastIndexOf(s, pos - 1);
    if (i !== -1 && pos - i <= max && i > best) best = i;
  }
  return best;
}

/**
 * Does the notice tie m to its via-person v in the text, rather than by a
 * shared surname alone? Two patterns:
 * - v shortly before m, joined without a list break or a new relation word:
 *   "daughter Valerie (Tom) Waldherr and their daughters Katie and Emma",
 *   "Jason O'Donnell (Ashley) and their children, Tyler";
 * - v in parentheses or an "of" phrase right after m: "Braedon (Tracey and
 *   Joel)", "Amy and Ben (children of John)".
 * "son Gary Morrison (Diane); four grandchildren … Jonathan Morrison" is not a
 * tie: a list break and the grandchildren keyword come between.
 */
export function viaTied(o: Obit, m: PNode, v: PNode): boolean {
  if (!o.text) return false;
  const t = textOf(o);
  const vh = nameHits(o, v);
  if (!vh.length) return false;
  const mForms = new Set(nameForms(m));
  if (nameForms(v).some((f) => mForms.has(f))) return false; // same first name: can't tell
  const stems = [...relationStems(m), "grand", "niece", "nephew", "great"];
  for (const h of nameHits(o, m)) {
    for (const x of vh) {
      if (x.pos < h.pos) {
        const gap = t.slice(x.pos + x.len, h.pos);
        if (gap.length > 150 || /[;:]/.test(gap) || stems.some((st) => gap.includes(st))) continue;
        if (/(\b(their|his|her)\s+(\w+\s+)?|'s\s+)(children|child|kids|sons?|daughters?|family|boys|girls)\b/.test(gap)) return true;
      } else if (x.pos > h.pos) {
        const gap = t.slice(h.pos + h.len, x.pos);
        if (gap.length > 45 || /[;:]/.test(gap)) continue;
        if (/\(/.test(gap) && !/\)/.test(gap) && (/\b(children|child|sons?|daughters?|of|parents|mother|father)\b/.test(gap) || gap.trim() === "(")) return true;
      }
    }
  }
  return false;
}

function clauseStart(t: string, pos: number, max: number): number {
  for (let i = pos - 1; i >= Math.max(0, pos - max); i--) if (";.:\n".includes(t[i])) return i + 1;
  let i = Math.max(0, pos - max);
  while (i > 0 && isWord(t[i - 1])) i++;
  return i;
}

function clauseEnd(t: string, pos: number, max: number): number {
  let depth = 0;
  for (let i = pos; i < Math.min(t.length, pos + max); i++) {
    const c = t[i];
    if (c === "(") depth++;
    else if (c === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (c === ";" || c === "." || c === ",")) return i;
  }
  let i = Math.min(t.length, pos + max);
  while (i < t.length && isWord(t[i])) i++;
  return i;
}

const MAX_QUOTE = 320;

function cut(o: Obit, lo: number, hi: number): string {
  const s = o.text.slice(lo, hi).replace(/\s+/g, " ").trim();
  const q = (lo > 0 ? "…" : "") + s + (hi < o.text.length ? "…" : "");
  return q.length > MAX_QUOTE ? q.slice(0, MAX_QUOTE - 1) + "…" : q;
}

function fallback(nodes: PNode[]): string {
  return "[as extracted] " + nodes.map((n) => (n.isSubject ? n.fullName : `${n.relationText}: ${n.fullName}`)).join("; ");
}

/**
 * The words of notice o that name these nodes, with the relation word before
 * them: "…his children John (Linda) of Moncton…". The subject node is not
 * searched for (the notice is about them). Falls back to the extraction's own
 * wording when the names cannot be found in the text.
 */
export function quoteFor(o: Obit, nodes: PNode[]): string {
  const ms = nodes.filter((n) => !n.isSubject);
  if (!o.text || !ms.length) return fallback(nodes.length ? nodes : [o.subject]);
  const t = textOf(o);
  const hits = ms.map((m) => nameHits(o, m));
  if (hits.some((h) => !h.length)) return fallback(nodes);
  // Choose one occurrence per node, minimising the span; ties go to the one
  // nearest after its relation keyword.
  let best: { lo: number; hi: number; score: number } | null = null;
  const stems = relationStems(ms[0]);
  for (const h0 of hits[0]) {
    let lo = h0.pos, hi = h0.pos + h0.len;
    for (const hs of hits.slice(1)) {
      let pick = hs[0];
      for (const h of hs) if (Math.abs(h.pos - h0.pos) < Math.abs(pick.pos - h0.pos)) pick = h;
      lo = Math.min(lo, pick.pos);
      hi = Math.max(hi, pick.pos + pick.len);
    }
    const k = keywordBefore(t, stems, lo, 200);
    const score = hi - lo + (k >= 0 ? lo - k : 400);
    if (!best || score < best.score) best = { lo: k >= 0 && lo - k <= 120 ? k : lo, hi, score };
  }
  if (!best || best.hi - best.lo > 400) return ms.map((m) => quoteFor(o, [m])).join(" … ");
  const lo = Math.min(best.lo, clauseStart(t, best.lo, 60));
  const hi = clauseEnd(t, best.hi, 90);
  return cut(o, lo, hi);
}
