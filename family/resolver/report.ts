// family/work/resolve-report.md: counts, distributions and spot-check samples.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { QueueResult } from "./adjudicate";
import type { Clusters } from "./clusters";
import type { Edge, Integrity } from "./graph";
import type { ObitRow } from "./load";
import type { Obit, PNode } from "./model";
import type { Candidate } from "./score";
import { OUT, round2, sample } from "./util";

interface ReportInput {
  rows: ObitRow[];
  obits: Map<string, Obit>;
  nodes: PNode[];
  people: { id: string; members: PNode[]; row: (string | number | null)[]; ownObit: string | null }[];
  edges: Edge[];
  cl: Clusters;
  personOf: (i: number) => string;
  phaseStats: Record<string, { candidates: number; merged: number; adjudicated: number }>;
  integ: Integrity;
  queue: QueueResult;
  warnings: string[];
  extractions: number;
  extractionFiles: number;
  decisions: number;
  candidates: Candidate[];
  runDate: string;
  latestNotice: string | null;
}

function hist(values: number[], buckets: number[]): string {
  const lines = ["| range | count |", "|---|---:|"];
  for (let i = 0; i < buckets.length - 1; i++) {
    const lo = buckets[i], hi = buckets[i + 1];
    const n = values.filter((v) => v >= lo && (i === buckets.length - 2 ? v <= hi : v < hi)).length;
    lines.push(`| ${lo.toFixed(2)}–${hi.toFixed(2)} | ${n} |`);
  }
  return lines.join("\n");
}

export function writeReport(r: ReportInput) {
  const nameOf = new Map(r.people.map((p) => [p.id, String(p.row[1])]));
  const subjectsPeople = r.people.filter((p) => p.members.some((n) => n.isSubject));
  const dupPeople = r.people.filter((p) => p.members.filter((n) => n.isSubject).length > 1);
  const multiObit = r.people.filter((p) => new Set(p.members.map((n) => n.obit)).size > 1);
  const L: string[] = [];
  L.push("# Family-tree resolver report", "");
  L.push(`Generated from inputs as of ${r.runDate}; newest notice ${r.latestNotice ?? "?"}.`, "");
  L.push("## Inputs", "");
  L.push(`- obituaries (export): ${r.rows.length}`);
  L.push(`- extractions: ${r.extractions} from ${r.extractionFiles} output files (${r.rows.length - r.extractions} obituaries not extracted yet or without text: subject only, from the obituaries table)`);
  L.push(`- relative mentions: ${r.nodes.filter((n) => !n.isSubject).length}`);
  L.push(`- adjudication decisions read: ${r.decisions}`, "");

  L.push("## People", "");
  L.push(`- people: **${r.people.length}**`);
  L.push(`- with their own obituary (subjects): ${subjectsPeople.length}`);
  L.push(`- duplicate obituaries merged: ${dupPeople.length} people have 2+ obituaries (${dupPeople.reduce((s, p) => s + p.members.filter((n) => n.isSubject).length - 1, 0)} extra notices)`);
  L.push(`- people appearing in 2+ obituaries: ${multiObit.length}`);
  L.push(`- is_deceased: 1 = ${r.people.filter((p) => p.row[12] === 1).length}, 0 = ${r.people.filter((p) => p.row[12] === 0).length}, unknown = ${r.people.filter((p) => p.row[12] === null).length}`, "");

  L.push("## Merges", "");
  L.push("| kind | candidates scored | merged | of which adjudicated |", "|---|---:|---:|---:|");
  for (const [k, s] of Object.entries(r.phaseStats)) L.push(`| ${k} | ${s.candidates} | ${s.merged} | ${s.adjudicated} |`);
  L.push("");
  L.push(`Total node merges applied: ${r.cl.merges.length}.`, "");
  L.push("### Candidate score distribution (best score per candidate)", "");
  const best = new Map<string, number>();
  for (const c of r.candidates) best.set(c.id, Math.max(best.get(c.id) ?? 0, c.p));
  L.push(hist([...best.values()], [0, 0.2, 0.4, 0.5, 0.6, 0.7, 0.85, 0.9, 0.95, 1]), "");
  L.push("### Applied merge scores", "");
  L.push(hist(r.cl.merges.map((m) => m.score), [0.85, 0.9, 0.95, 0.99, 1]), "");

  L.push("## Relationships", "");
  L.push("| type | qualifier | confirmed | possible |", "|---|---|---:|---:|");
  const groups = new Map<string, { c: number; p: number }>();
  for (const e of r.edges) {
    const k = `${e.type}|${e.qualifier ?? "—"}`;
    const g = groups.get(k) ?? { c: 0, p: 0 };
    if (round2(e.confidence) >= 0.85) g.c++;
    else g.p++;
    groups.set(k, g);
  }
  for (const [k, g] of [...groups].sort()) {
    const [t, q] = k.split("|");
    L.push(`| ${t} | ${q} | ${g.c} | ${g.p} |`);
  }
  L.push("", `Total: ${r.edges.length} (${r.edges.filter((e) => round2(e.confidence) >= 0.85).length} confirmed, ${r.edges.filter((e) => round2(e.confidence) < 0.85).length} possible; ${r.edges.filter((e) => e.inferred).length} inferred sibling edges).`, "");
  L.push("### Edge confidence distribution", "");
  L.push(hist(r.edges.map((e) => e.confidence), [0.5, 0.6, 0.7, 0.85, 0.9, 0.95, 0.99, 1]), "");
  L.push("### Integrity", "");
  L.push(`- self-edges dropped (both ends merged into one person): ${r.integ.selfEdges}`);
  L.push(`- sibling/parent edges dropped between two records the family context identifies as one person: ${r.integ.sameByContext} (${r.integ.sameByContextPeople} people)`);
  L.push(`- contradictory edges dropped (same pair, two types or both directions): ${r.integ.contradictions}`);
  L.push(`- extra natural parents dropped (kept the two strongest): ${r.integ.extraParents}`);
  L.push(`- parent-cycle edges dropped: ${r.integ.cycleEdges}`);
  L.push(`- edges below 0.5 not emitted: ${r.integ.belowThreshold}`, "");

  L.push("## Adjudication queue", "");
  L.push(`- open items written: ${r.queue.queued} in ${r.queue.shards} shard(s) under family/work/adjudicate/queue/`);
  L.push(`- claimed, awaiting decisions: ${r.queue.inProgress} (abandoned claims requeued: ${r.queue.abandoned} shard(s))`);
  L.push(`- already decided (not requeued): ${r.queue.decided}`, "");

  L.push("## 20 random merges", "");
  for (const m of sample(r.cl.merges, 20, 1)) {
    const a = r.nodes[m.a], b = r.nodes[m.b];
    const desc = (n: PNode) =>
      n.isSubject ? `**${n.fullName}** — subject of ${n.obit}` : `**${n.fullName}** — ${n.relationText} in ${n.obit} (${r.obits.get(n.obit)!.subject.fullName})`;
    L.push(`- ${m.kind}, score ${round2(m.score)}${m.adjudicated ? " (adjudicated)" : ""} → ${r.personOf(m.a)} "${nameOf.get(r.personOf(m.a))}"`);
    L.push(`  - A: ${desc(a)}`, `  - B: ${desc(b)}`);
    L.push(`  - evidence: ${m.reasons.join("; ")}`);
  }
  L.push("", "## 20 random 'possible' edges", "");
  const possible = r.edges.filter((e) => round2(e.confidence) < 0.85);
  for (const e of sample(possible, 20, 2)) {
    const rel = e.type === "parent" ? "is a parent of" : e.type === "spouse" ? "spouse of" : "sibling of";
    L.push(`- **${nameOf.get(e.a)}** (${e.a}) ${rel} **${nameOf.get(e.b)}** (${e.b}) — ${e.type}${e.qualifier ? `/${e.qualifier}` : ""}, confidence ${round2(e.confidence)}`);
    L.push(`  - evidence: ${e.evidence.join(", ")}`);
    for (const w of e.why) L.push(`  - ${w}`);
  }
  if (r.warnings.length) {
    L.push("", "## Warnings", "");
    for (const w of r.warnings.slice(0, 100)) L.push(`- ${w}`);
    if (r.warnings.length > 100) L.push(`- … ${r.warnings.length - 100} more`);
  }
  writeFileSync(join(OUT, "resolve-report.md"), L.join("\n") + "\n");
}
