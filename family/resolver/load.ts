// Read every input: the obituaries export, the input shards (body text),
// the extraction outputs and the adjudication decisions.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { Relation } from "./relations";
import { OUT, RESOLVER, WORK } from "./util";

export interface ObitRow {
  id: string;
  source: string;
  name: string;
  funeral_home: string;
  birth_date: string | null;
  passing_date: string | null;
  funeral_date: string | null;
  source_created_at: string | null;
  text_len: number | null;
}

export interface Subject {
  full_name: string;
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  nicknames: string[];
  sex: "M" | "F" | null;
  birth_date: string | null;
  birth_place: string | null;
  death_date: string | null;
  death_place: string | null;
  residence: string | null;
  age: number | null;
}

export interface Relative {
  ref: string;
  name: string;
  given_names: string | null;
  surname: string | null;
  maiden_name: string | null;
  nicknames: string[];
  sex: "M" | "F" | null;
  relation: Relation;
  relation_text: string;
  qualifier: "step" | "half" | "adoptive" | "foster" | null;
  deceased: boolean | null;
  residence: string | null;
  spouse_ref: string | null;
  via_ref: string | null;
}

export interface Extraction {
  obituary_id: string;
  subject: Subject;
  relatives: Relative[];
}

export interface ExtractionRecord {
  data: Extraction;
  raw: string; // the record's JSON as stored in obituary_extractions.data
  file: string;
  extractor: string;
  extracted_at: string;
}

export const OBITS_EXPORT = join(RESOLVER, "data", "obituaries.json");

export function loadObituaries(): ObitRow[] {
  if (!existsSync(OBITS_EXPORT)) {
    throw new Error(`${OBITS_EXPORT} is missing — run: bun family/resolver/export.ts`);
  }
  const rows = JSON.parse(readFileSync(OBITS_EXPORT, "utf8")) as ObitRow[];
  return rows;
}

/** Body text per obituary from the input shards (queue + claimed). */
export function loadBodyTexts(): Map<string, string> {
  const texts = new Map<string, string>();
  for (const dir of ["queue", "claimed"]) {
    const d = join(WORK, dir);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).sort()) {
      if (!f.endsWith(".jsonl")) continue;
      for (const line of readFileSync(join(d, f), "utf8").split("\n")) {
        if (!line.trim()) continue;
        try {
          const o = JSON.parse(line) as { obituary_id: string; body_text: string | null };
          if (o.body_text) texts.set(o.obituary_id, o.body_text);
        } catch {
          /* ignore a torn line */
        }
      }
    }
  }
  return texts;
}

const RELATIONS = new Set([
  "spouse", "partner", "former_spouse", "parent", "child", "sibling", "grandparent", "grandchild",
  "great_grandparent", "grandchild_in_law", "great_grandchild", "great_great_grandchild", "parent_in_law",
  "child_in_law", "sibling_in_law", "aunt_uncle", "niece_nephew", "great_aunt_uncle", "grand_niece_nephew",
  "cousin", "godparent", "godchild", "other",
]);

/** Light structural check; the full one is family/validate.py. Returns an error or null. */
function checkRecord(o: unknown): string | null {
  if (!o || typeof o !== "object") return "not an object";
  const r = o as Partial<Extraction>;
  if (typeof r.obituary_id !== "string") return "no obituary_id";
  if (!r.subject || typeof r.subject !== "object" || typeof r.subject.full_name !== "string") return "bad subject";
  if (!Array.isArray(r.relatives)) return "relatives not an array";
  const refs = new Set<string>();
  for (const rel of r.relatives) {
    if (!rel || typeof rel !== "object" || typeof rel.ref !== "string") return "bad relative";
    if (!RELATIONS.has(rel.relation)) return `bad relation ${rel.relation}`;
    if (refs.has(rel.ref)) return `duplicate ref ${rel.ref}`;
    refs.add(rel.ref);
    if (!Array.isArray(rel.nicknames)) rel.nicknames = [];
  }
  if (!Array.isArray(r.subject.nicknames)) r.subject.nicknames = [];
  for (const rel of r.relatives) {
    if (rel.spouse_ref && (!refs.has(rel.spouse_ref) || rel.spouse_ref === rel.ref)) rel.spouse_ref = null;
    if (rel.via_ref && (!refs.has(rel.via_ref) || rel.via_ref === rel.ref)) rel.via_ref = null;
  }
  return null;
}

/** Which agent claimed each shard, from claims.log (last claim wins). */
function shardAgents(): Map<string, string> {
  const m = new Map<string, string>();
  const log = join(WORK, "claims.log");
  if (!existsSync(log)) return m;
  for (const line of readFileSync(log, "utf8").split("\n")) {
    const [, agent, shard] = line.trim().split(/\s+/);
    if (agent && shard) m.set(shard.replace(/\.jsonl$/, ""), agent);
  }
  return m;
}

export interface LoadedExtractions {
  records: Map<string, ExtractionRecord>;
  warnings: string[];
  files: number;
  newestMtime: number;
}

export function loadExtractions(knownIds: Set<string>): LoadedExtractions {
  // RESOLVER_EXTRACTIONS_DIR: alternative input directory (testing id stability on subsets).
  const dir = process.env.RESOLVER_EXTRACTIONS_DIR ?? join(WORK, "out");
  const records = new Map<string, ExtractionRecord>();
  const warnings: string[] = [];
  let files = 0;
  let newestMtime = 0;
  if (!existsSync(dir)) return { records, warnings, files, newestMtime };
  const agents = shardAgents();
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith(".json")) continue;
    const path = join(dir, f);
    let arr: unknown;
    try {
      arr = JSON.parse(readFileSync(path, "utf8"));
    } catch (e) {
      warnings.push(`${f}: not valid JSON yet (${(e as Error).message.slice(0, 80)}) — skipped`);
      continue;
    }
    if (!Array.isArray(arr)) {
      warnings.push(`${f}: not an array — skipped`);
      continue;
    }
    files++;
    const st = statSync(path);
    newestMtime = Math.max(newestMtime, st.mtimeMs);
    const shard = basename(f, ".json");
    const agent = agents.get(shard);
    const extractor = `claude sonnet via herdr agent${agent ? ` ${agent}` : ""} (${shard})`;
    for (const o of arr) {
      const err = checkRecord(o);
      if (err) {
        warnings.push(`${f}: ${(o as { obituary_id?: string })?.obituary_id ?? "?"}: ${err} — skipped`);
        continue;
      }
      const rec = o as Extraction;
      if (!knownIds.has(rec.obituary_id)) {
        warnings.push(`${f}: ${rec.obituary_id} is not in the obituaries export — skipped`);
        continue;
      }
      records.set(rec.obituary_id, {
        data: rec,
        raw: JSON.stringify(rec),
        file: f,
        extractor,
        extracted_at: new Date(st.mtimeMs).toISOString(),
      });
    }
  }
  return { records, warnings, files, newestMtime };
}

export interface Decision {
  id: string;
  decision: "same" | "different" | "unsure";
  confidence: number | null;
  reason: string;
  file: string;
}

export const ADJ = join(WORK, "adjudicate");
/** Where the queue and merge log are written (ADJ unless RESOLVER_OUT_DIR is set). */
export const ADJ_OUT = join(OUT, "adjudicate");

export function loadDecisions(): { decisions: Map<string, Decision>; warnings: string[] } {
  const decisions = new Map<string, Decision>();
  const warnings: string[] = [];
  const dir = join(ADJ, "out");
  if (!existsSync(dir)) return { decisions, warnings };
  for (const f of readdirSync(dir).sort()) {
    if (!f.endsWith(".json")) continue;
    let arr: unknown;
    try {
      arr = JSON.parse(readFileSync(join(dir, f), "utf8"));
    } catch {
      warnings.push(`adjudicate/out/${f}: not valid JSON — skipped`);
      continue;
    }
    if (!Array.isArray(arr)) continue;
    for (const d of arr as Partial<Decision>[]) {
      if (!d || typeof d.id !== "string" || !["same", "different", "unsure"].includes(d.decision as string)) {
        warnings.push(`adjudicate/out/${f}: bad item ${JSON.stringify(d).slice(0, 80)}`);
        continue;
      }
      decisions.set(d.id, {
        id: d.id,
        decision: d.decision as Decision["decision"],
        confidence: typeof d.confidence === "number" ? d.confidence : null,
        reason: typeof d.reason === "string" ? d.reason : "",
        file: f,
      });
    }
  }
  return { decisions, warnings };
}
