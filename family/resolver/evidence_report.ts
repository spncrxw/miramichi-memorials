// <out>/evidence-report.md: proof levels and evidence before/after each step,
// conflicts, the FAN pass, external research, and samples for spot checks.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ConflictQueueResult, Conflict, JudgeInput } from "./conflicts";
import { LEVELS, levelOf, type FanResult, type PersonInfo, type ProofLevel, type RelState, type StageOpts } from "./evidence";
import type { DuplicateCouples, ExternalInput } from "./external";
import type { Dropped } from "./graph";
import { OUT, round2, sample } from "./util";

interface Input {
  emitted: RelState[];
  levels: Map<string, { level: ProofLevel; argument: string | null; setBy: string }>;
  states: Map<string, RelState>;
  conflicts: Conflict[];
  cqueue: ConflictQueueResult;
  fan: FanResult[];
  external: ExternalInput;
  externalUnmatched: number;
  judged: JudgeInput;
  extraResolved: number;
  samePerson: number;
  integrityDropped: Dropped[];
  pinfo: Map<string, PersonInfo>;
  dupCouples: DuplicateCouples[];
  runDate: string;
}

const STAGES: [string, StageOpts][] = [
  ["1. obituaries, by rule", { conflicts: false, fan: false, judges: false, research: false }],
  ["2. + conflict rules", { conflicts: true, fan: false, judges: false, research: false }],
  ["3. + FAN pass", { conflicts: true, fan: true, judges: false, research: false }],
  ["4. + judges' decisions", { conflicts: true, fan: true, judges: true, research: false }],
  ["5. + external research (final)", { conflicts: true, fan: true, judges: true, research: true }],
];

function count<T>(xs: T[], f: (x: T) => string): Map<string, number> {
  const m = new Map<string, number>();
  for (const x of xs) m.set(f(x), (m.get(f(x)) ?? 0) + 1);
  return m;
}

export function writeEvidenceReport(r: Input) {
  const L: string[] = [];
  const name = (p: string) => r.pinfo.get(p)?.name ?? p;
  const final = (st: RelState) => r.levels.get(st.rel_id)!;
  const rows = r.emitted.flatMap((st) => st.rows);
  L.push("# Relationship evidence and proof levels", "");
  L.push(`Generated ${r.runDate}. Method: family/RESEARCH-PLAN.md (Phase A), family/resolver/README.md#evidence.`, "");
  L.push("## Headline", "");
  const disproven = r.emitted.filter((st) => final(st).level === "disproven").length;
  L.push(`- relationships: **${r.emitted.length}** (${r.emitted.length - disproven} displayed, ${disproven} disproven and kept for the record)`);
  L.push(`- evidence rows: **${rows.length}** (${rows.filter((x) => x.evidence === "direct").length} direct, ${rows.filter((x) => x.evidence === "indirect").length} indirect, ${rows.filter((x) => x.evidence === "negative").length} negative; ${rows.filter((x) => x.verdict === "contradicts").length} contradict)`);
  const withDirect = r.emitted.filter((st) => st.rows.some((x) => x.verdict === "supports" && x.evidence === "direct")).length;
  L.push(`- relationships with direct supporting evidence: ${withDirect}; indirect only: ${r.emitted.length - withDirect}`);
  L.push(`- conflicts found: ${r.conflicts.length} (+ ${r.samePerson} same-person links and ${r.extraResolved} extra-parent inferences resolved by rule); queued for judges: ${r.cqueue.queued} in ${r.cqueue.shards} shards; decided: ${r.cqueue.decided}`);
  L.push(`- FAN pass: ${r.fan.length} surname-only parent links checked; ${r.fan.filter((f) => f.outcome === "upgraded").length} upgraded, ${r.fan.filter((f) => f.outcome === "corroborated").length} corroborated, ${r.fan.filter((f) => f.outcome === "disproven").length} dropped, ${r.fan.filter((f) => f.outcome === "conflict").length} to judges`);
  L.push(`- external research: ${r.external.rows.length} evidence rows read from ${r.external.files.length} files (${r.externalUnmatched} for relationships not in this run), ${r.external.conclusions.size} conclusions`, "");

  L.push("## Proof levels, step by step", "");
  L.push("Each column adds one step to the one before, over the same relationships (the final set).", "");
  const stageLv = STAGES.map(([, o]) => count(r.emitted, (st) => levelOf(st, o).level));
  L.push(`| level | ${STAGES.map(([n]) => n).join(" | ")} |`, `|---|${STAGES.map(() => "---:").join("|")}|`);
  for (const lv of LEVELS) L.push(`| ${lv} | ${stageLv.map((m) => m.get(lv) ?? 0).join(" | ")} |`);
  L.push("");
  L.push("### Before: model status → after: proof level", "");
  L.push(`| status | ${LEVELS.join(" | ")} |`, `|---|${LEVELS.map(() => "---:").join("|")}|`);
  for (const s of ["confirmed", "possible"]) {
    const xs = r.emitted.filter((st) => (round2(st.edge.confidence) >= 0.85 ? "confirmed" : "possible") === s);
    const m = count(xs, (st) => final(st).level);
    L.push(`| ${s} | ${LEVELS.map((lv) => m.get(lv) ?? 0).join(" | ")} |`);
  }
  L.push("");
  L.push("### By relationship type", "");
  L.push(`| type | qualifier | ${LEVELS.join(" | ")} |`, `|---|---|${LEVELS.map(() => "---:").join("|")}|`);
  const types = count(r.emitted, (st) => `${st.edge.type}|${st.edge.qualifier ?? "—"}`);
  for (const k of [...types.keys()].sort()) {
    const [t, q] = k.split("|");
    const m = count(r.emitted.filter((st) => `${st.edge.type}|${st.edge.qualifier ?? "—"}` === k), (st) => final(st).level);
    L.push(`| ${t} | ${q} | ${LEVELS.map((lv) => m.get(lv) ?? 0).join(" | ")} |`);
  }
  L.push("");
  L.push("### Who set the final level", "");
  for (const [k, v] of [...count(r.emitted, (st) => final(st).setBy)].sort()) L.push(`- ${k}: ${v}`);
  L.push("");

  L.push("## Evidence rows", "");
  L.push("| source | evidence | supports | contradicts |", "|---|---|---:|---:|");
  const ev = count(rows, (x) => `${x.source_type} (${x.added_by})|${x.evidence}|${x.verdict}`);
  const keys = [...new Set([...ev.keys()].map((k) => k.split("|").slice(0, 2).join("|")))].sort();
  for (const k of keys) L.push(`| ${k.replace("|", " | ")} | ${ev.get(`${k}|supports`) ?? 0} | ${ev.get(`${k}|contradicts`) ?? 0} |`);
  L.push("");
  L.push("### What notice support rests on (one row per notice per relationship)", "");
  const basis = count(r.emitted.flatMap((st) => st.edge.support), (s) => s.basis);
  L.push("| basis | rows |", "|---|---:|");
  for (const [k, v] of [...basis].sort((a, b) => b[1] - a[1])) L.push(`| ${k} | ${v} |`);
  L.push("");
  L.push("Direct: stated, couple, in-law, via (descent tied to the parent in the text). Everything else is indirect; co-siblings, co-children and parents-of-siblings are strong indirect evidence (probable from one notice, proven from two).", "");

  L.push("## Conflicts", "");
  L.push("| kind | found | relationships at stake | judged | open |", "|---|---:|---:|---:|---:|");
  for (const [k, n] of [...count(r.conflicts, (c) => c.kind)].sort()) {
    const cs = r.conflicts.filter((c) => c.kind === k);
    const rels = new Set(cs.flatMap((c) => c.rels));
    const judged = [...rels].filter((x) => r.judged.decisions.has(x)).length;
    L.push(`| ${k} | ${n} | ${rels.size} | ${judged} | ${rels.size - judged} |`);
  }
  L.push(`| same person under two records (self-links), by rule | ${r.samePerson} | ${r.samePerson} | — | 0 |`);
  L.push(`| extra parent inferred against two directly stated parents, by rule | ${r.extraResolved} | ${r.extraResolved} | — | 0 |`);
  L.push("");
  L.push(`Queue: ${r.cqueue.queued} items in ${r.cqueue.shards} shards under conflicts/queue/ (family/CONFLICTS.md); ${r.cqueue.inProgress} claimed, ${r.cqueue.decided} decided, ${r.cqueue.abandoned} abandoned claims requeued.`);
  const drops = count(r.integrityDropped, (d) => d.reason);
  L.push(`Integrity also dropped (not emitted): ${[...drops].map(([k, v]) => `${k} ${v}`).join(", ")}.`, "");
  for (const k of [...new Set(r.conflicts.map((c) => c.kind))].sort()) {
    L.push(`### ${k}: 3 examples`, "");
    for (const c of sample(r.conflicts.filter((x) => x.kind === k), 3, 7)) L.push(`- ${c.id}: ${c.summary.slice(0, 400)}`);
    L.push("");
  }

  L.push("## FAN pass (surname-only parent links)", "");
  const rel = [...new Set(r.fan.map((f) => f.relation))].sort();
  const outs = ["upgraded", "corroborated", "disproven", "conflict", "none"];
  L.push(`| via relation | ${outs.join(" | ")} |`, `|---|${outs.map(() => "---:").join("|")}|`);
  for (const x of rel) {
    const m = count(r.fan.filter((f) => f.relation === x), (f) => f.outcome);
    L.push(`| ${x} | ${outs.map((o) => m.get(o) ?? 0).join(" | ")} |`);
  }
  L.push("");
  for (const o of ["upgraded", "corroborated", "disproven", "conflict"]) {
    const xs = r.fan.filter((f) => f.outcome === o);
    if (!xs.length) continue;
    L.push(`### ${o}: 3 examples`, "");
    for (const f of sample(xs, 3, 11)) L.push(`- ${f.rel_id}: ${f.argument?.slice(0, 500)}`);
    L.push("");
  }

  L.push("## External research", "");
  L.push(`- files: ${r.external.files.length ? r.external.files.join(", ") : "none yet"}`);
  L.push(`- findings read: ${r.external.findings} (${r.external.findingsNoRel} about new facts, not a relationship); NBGS wedding items: ${r.external.weddingItems}`);
  L.push(`- evidence rows ingested: ${r.external.rows.length - r.externalUnmatched}; for relationships not in this run (ids changed or link dropped): ${r.externalUnmatched}`);
  L.push(`- conclusions read: ${r.external.conclusions.size}; final level set by research: ${r.emitted.filter((st) => final(st).setBy === "research").length}`, "");

  L.push("## Merge hints (not applied)", "");
  const live = r.dupCouples.filter((g) => new Set(g.couples.flatMap((c) => [c.husband, c.wife]).filter((p) => r.pinfo.has(p))).size > 2);
  L.push(`- NBGS wedding records that fit two or more tree couples (nbgs/wedding_duplicate_couples.json): ${r.dupCouples.length} records, ${r.dupCouples.reduce((n, g) => n + g.couples.length, 0)} couples; ${live.length} still split across 3+ person records in this run.`);
  L.push("  These are almost always one couple under several unmerged records. They belong in the adjudication queue as merge candidates (family/ADJUDICATION.md), not in proof levels; nothing here merges them.");
  for (const g of sample(live, 10, 5))
    L.push(`  - record ${g.record_id}: ${g.couples.map((c) => `${c.husband_name} (${c.husband}) + ${c.wife_name} (${c.wife})`).join(" / ")}`);
  L.push(`- judges' "duplicate record" conclusions: ${r.judged.duplicates.length}${r.judged.duplicates.length ? "" : " (none yet)"}`);
  for (const d of r.judged.duplicates.slice(0, 20)) L.push(`  - ${d.rel_id} (item ${d.item}): same person as ${d.same_as}`);
  L.push("");

  L.push("## 20 random relationships per proof level", "");
  for (const lv of LEVELS) {
    const xs = r.emitted.filter((st) => final(st).level === lv);
    L.push(`### ${lv} (${xs.length})`, "");
    for (const st of sample(xs, 20, LEVELS.indexOf(lv) + 21)) {
      const e = st.edge;
      const what = e.type === "parent" ? "is a parent of" : e.type === "spouse" ? "spouse of" : "sibling of";
      L.push(`- **${name(e.a)}** ${what} **${name(e.b)}**${e.qualifier ? ` (${e.qualifier})` : ""} — ${st.rel_id}, confidence ${round2(e.confidence)}, set by ${final(st).setBy}`);
      if (final(st).argument) L.push(`  - argument: ${final(st).argument!.slice(0, 600)}`);
      for (const x of st.rows.slice(0, 5))
        L.push(`  - ${x.evidence}${x.verdict === "contradicts" ? " (contradicts)" : ""}, ${x.obituary_id ?? x.source_type}: “${(x.quote ?? "").slice(0, 220)}”`);
      if (st.rows.length > 5) L.push(`  - … ${st.rows.length - 5} more`);
    }
    L.push("");
  }
  writeFileSync(join(OUT, "evidence-report.md"), L.join("\n") + "\n");
}
