// External research results as evidence: research agents' findings and
// conclusions (family/RESEARCH-AGENT.md, research/out and research/pilot-*/out)
// and the NBGS wedding matcher's output (nbgs/wedding_evidence.json,
// nbgs/wedding_conflicts.json). Every input is optional.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { LEVELS, relId, type Decided, type EvRow, type ProofLevel } from "./evidence";
import { WORK } from "./util";

export interface ExternalInput {
  rows: EvRow[];
  conclusions: Map<string, Decided & { contradicted: boolean }>;
  files: string[];
  findings: number; // all findings read
  findingsNoRel: number; // findings about a new fact (rel_id null): not relationship evidence
  conclusionsRead: number;
  weddingItems: number;
  warnings: string[];
}

const SOURCE_CLASS = new Set(["original", "derivative", "authored"]);
const INFORMATION = new Set(["primary", "secondary", "undetermined"]);
const EVIDENCE = new Set(["direct", "indirect", "negative"]);

/** Record category from the way a finding names its source. */
export function sourceType(text: string): EvRow["source_type"] {
  const t = text.toLowerCase();
  if (/census/.test(t)) return "census";
  if (/headstone|gravestone|cemetery|burial|memorial/.test(t)) return "cemetery";
  if (/wedding|marriage|birth|baptism|death regist|vital|panb|registration/.test(t)) return "vital_record";
  if (/church|parish/.test(t)) return "church";
  if (/obituar|newspaper|advocate|leader|times|gazette|funeral home/.test(t)) return "newspaper";
  return "other";
}

function readJson(path: string, warnings: string[]): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    warnings.push(`${path}: not valid JSON (${(e as Error).message.slice(0, 80)}) — skipped`);
    return null;
  }
}

const iso = (path: string) => new Date(statSync(path).mtimeMs).toISOString();

interface Finding {
  rel_id: string | null;
  verdict: string;
  summary: string;
  citation: string;
  url: string | null;
  source_class: string;
  information: string;
  evidence: string;
}

export function loadExternal(): ExternalInput {
  const res: ExternalInput = { rows: [], conclusions: new Map(), files: [], findings: 0, findingsNoRel: 0, conclusionsRead: 0, weddingItems: 0, warnings: [] };
  const R = join(WORK, "research");
  const dirs = existsSync(R)
    ? [join(R, "out"), ...readdirSync(R).filter((d) => /^pilot-/.test(d)).sort().map((d) => join(R, d, "out"))]
    : [];
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir).sort()) {
      if (!f.endsWith(".json")) continue;
      const path = join(dir, f);
      const arr = readJson(path, res.warnings);
      if (!Array.isArray(arr)) continue;
      res.files.push(path.slice(WORK.length + 1));
      const at = iso(path);
      for (const unit of arr as { findings?: Finding[]; conclusions?: { rel_id: string; proof_level: string; argument: string }[] }[]) {
        const contradicted = new Set<string>();
        for (const fd of unit.findings ?? []) {
          res.findings++;
          if (!fd?.rel_id) {
            res.findingsNoRel++;
            continue;
          }
          if (!fd.citation?.trim()) continue;
          const verdict = fd.verdict === "contradicts" ? "contradicts" : "supports";
          if (verdict === "contradicts") contradicted.add(fd.rel_id);
          res.rows.push({
            rel_id: fd.rel_id,
            source_type: sourceType(`${fd.citation} ${fd.summary}`),
            obituary_id: null,
            citation: fd.citation.trim(),
            url: fd.url || null,
            quote: fd.summary || null,
            verdict,
            source_class: SOURCE_CLASS.has(fd.source_class) ? (fd.source_class as EvRow["source_class"]) : null,
            information: INFORMATION.has(fd.information) ? (fd.information as EvRow["information"]) : null,
            evidence: EVIDENCE.has(fd.evidence) ? (fd.evidence as EvRow["evidence"]) : "indirect",
            added_by: "research agent",
            added_at: at,
            stage: "research",
            source: `ext:${fd.citation.trim()}`, // a search URL can cover many records; the citation names one
          });
        }
        for (const c of unit.conclusions ?? []) {
          if (!c?.rel_id || !LEVELS.includes(c.proof_level as ProofLevel) || !c.argument?.trim()) continue;
          res.conclusionsRead++;
          res.conclusions.set(c.rel_id, { level: c.proof_level as ProofLevel, argument: c.argument.trim(), by: path.slice(WORK.length + 1), contradicted: contradicted.has(c.rel_id) });
        }
      }
    }
  }
  // NBGS wedding matcher.
  for (const [file, defaultVerdict] of [["wedding_evidence.json", "supports"], ["wedding_conflicts.json", "contradicts"]] as const) {
    const path = join(WORK, "nbgs", file);
    if (!existsSync(path)) continue;
    const raw = readJson(path, res.warnings);
    const items = Array.isArray(raw) ? raw : Array.isArray((raw as { items?: unknown[] })?.items) ? (raw as { items: unknown[] }).items : null;
    if (!items) {
      if (raw !== null) res.warnings.push(`nbgs/${file}: expected an array of items — skipped`);
      continue;
    }
    res.files.push(`nbgs/${file}`);
    const at = iso(path);
    for (const it of items as Record<string, unknown>[]) {
      const a = typeof it.person_a === "string" ? it.person_a : null, b = typeof it.person_b === "string" ? it.person_b : null;
      const rel = typeof it.rel_id === "string" ? it.rel_id : a && b ? relId(a < b ? a : b, a < b ? b : a, "spouse") : null;
      const citation = typeof it.citation === "string" ? it.citation.trim() : "";
      if (!rel || !citation) {
        res.warnings.push(`nbgs/${file}: item without rel_id/people or citation — skipped`);
        continue;
      }
      res.weddingItems++;
      const verdict = it.verdict === "supports" || it.verdict === "contradicts" ? it.verdict : defaultVerdict;
      const extra = [it.marriage_year ? `married ${it.marriage_year}` : null, it.maiden_name_found ? `bride's maiden name ${it.maiden_name_found}` : null].filter(Boolean).join("; ");
      const quote = typeof it.quote === "string" && it.quote.trim() ? it.quote.trim() : extra || null;
      res.rows.push({
        rel_id: rel,
        source_type: "vital_record",
        obituary_id: null,
        citation,
        url: typeof it.url === "string" ? it.url : null,
        quote,
        verdict,
        source_class: SOURCE_CLASS.has(it.source_class as string) ? (it.source_class as EvRow["source_class"]) : "derivative",
        information: INFORMATION.has(it.information as string) ? (it.information as EvRow["information"]) : "primary",
        evidence: EVIDENCE.has(it.evidence as string) ? (it.evidence as EvRow["evidence"]) : "direct",
        added_by: "research agent",
        added_at: at,
        stage: "research",
        source: `ext:${citation}`,
      });
    }
  }
  return res;
}

export interface DuplicateCouples {
  record_id: string;
  couples: { rel_id: string; husband: string; husband_name: string; wife: string; wife_name: string }[];
}

/**
 * nbgs/wedding_duplicate_couples.json: tree couples that one wedding record
 * fits, almost always one couple under two or three unmerged records. Merge
 * hints for adjudication; the resolver lists them in the evidence report.
 */
export function loadDuplicateCouples(warnings: string[]): DuplicateCouples[] {
  const path = join(WORK, "nbgs", "wedding_duplicate_couples.json");
  if (!existsSync(path)) return [];
  const raw = readJson(path, warnings);
  return Array.isArray(raw) ? (raw as DuplicateCouples[]).filter((g) => g && Array.isArray(g.couples)) : [];
}
