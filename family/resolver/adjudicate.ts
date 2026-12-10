// The ambiguity queue: uncertain merges for LLM agents to decide
// (family/ADJUDICATION.md). Decisions come back from adjudicate/out/*.json.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Clusters } from "./clusters";
import { ADJ, ADJ_OUT } from "./load";
import type { Obit, PNode } from "./model";
import { round2 } from "./util";
import type { Candidate, Context } from "./score";

export const SHARD_SIZE = 50;
export const QUEUE_MIN = 0.4;
export const MERGE_MIN = 0.85;

function shardNumber(name: string): number {
  const m = name.match(/^a(\d+)\.jsonl?$/);
  return m ? +m[1] : 0;
}

function idsIn(file: string): string[] {
  const ids: string[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      ids.push((JSON.parse(line) as { id: string }).id);
    } catch {
      /* torn line */
    }
  }
  return ids;
}

function excerpt(text: string, n: PNode): string {
  if (!text) return "";
  if (n.isSubject) return text.length > 1500 ? text.slice(0, 1500) + " …" : text;
  const words = [...n.givenToks, ...n.nicknames.map((x) => x.toLowerCase())].filter((w) => w.length > 1);
  const sentences = text.split(/(?<=[.;!?])\s+/);
  const hits = sentences.filter((s) => {
    const f = s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    return words.some((w) => f.includes(w));
  });
  const head = text.slice(0, 300);
  let body = hits.join(" ");
  if (body.length > 1200) body = body.slice(0, 1200) + " …";
  return body.startsWith(head.slice(0, 50)) ? body : `${head}${text.length > 300 ? " …" : ""}\n[…] ${body}`;
}

function relativesSummary(o: Obit): string[] {
  return o.relatives.slice(0, 60).map((r) => {
    const bits = [`${r.fullName} — ${r.relationText}`];
    if (r.deceased === true) bits.push("(late)");
    if (r.residence) bits.push(`of ${r.residence}`);
    if (r.spouseRef) bits.push(`spouse ${o.byRef.get(r.spouseRef)?.fullName ?? r.spouseRef}`);
    return bits.join(" ");
  });
}

export function side(ctx: Context, cl: Clusters, i: number) {
  const n = ctx.nodes[i];
  const o = ctx.obits.get(n.obit)!;
  const others = cl
    .members(i)
    .filter((j) => j !== i)
    .slice(0, 12)
    .map((j) => {
      const x = ctx.nodes[j];
      return x.isSubject ? `${x.obit}: subject` : `${x.obit}: ${x.relationText} of ${ctx.obits.get(x.obit)!.subject.fullName}`;
    });
  return {
    node: n.key,
    obituary_id: n.obit,
    role: n.isSubject ? "subject" : "mentioned",
    name: n.fullName,
    given_names: n.given,
    surname: n.surname,
    maiden_name: n.maiden,
    nicknames: n.nicknames,
    sex: n.sex,
    ...(n.isSubject
      ? { birth_date: n.birthDate, death_date: n.deathDate, residence: n.residence }
      : {
          relation: n.relation,
          relation_text: n.relationText,
          qualifier: n.qualifier,
          deceased: n.deceased,
          residence: n.residence,
          spouse: n.spouseRef ? (o.byRef.get(n.spouseRef)?.fullName ?? null) : null,
          via: n.viaRef ? (o.byRef.get(n.viaRef)?.fullName ?? null) : null,
          subject_of_obituary: o.subject.fullName,
        }),
    obituary: {
      id: o.row.id,
      name: o.row.name,
      funeral_home: o.row.funeral_home,
      death_date: o.row.passing_date ?? o.subject.deathDate,
      birth_date: o.subject.birthDate,
      subject_residence: o.subject.residence,
    },
    already_linked_to: others,
    relatives_in_obituary: relativesSummary(o),
    excerpt: excerpt(o.text, n),
  };
}

export function queueItem(ctx: Context, cl: Clusters, c: Candidate) {
  return {
    id: c.id,
    kind: c.kind,
    score: round2(c.p),
    question:
      c.kind === "duplicate-subject"
        ? "Are these two obituaries about the same person?"
        : c.kind === "mention-subject"
          ? "Is the relative named in obituary A the person whose own obituary is B?"
          : c.kind === "couple"
            ? "Is the couple named in obituary A the same couple named in obituary B?"
            : "Is the relative named in obituary A the same person as the relative named in obituary B?",
    a: side(ctx, cl, c.a),
    b: side(ctx, cl, c.b),
    also_merges: c.extra.map(([x, y]) => ({ a: ctx.nodes[x].key, a_name: ctx.nodes[x].fullName, b: ctx.nodes[y].key, b_name: ctx.nodes[y].fullName })),
    evidence_for: c.for,
    evidence_against: c.against,
  };
}

export interface QueueResult {
  queued: number;
  shards: number;
  inProgress: number;
  decided: number;
  abandoned: number; // claimed shards with no output after 3 hours (items requeued)
}

/** Rewrite adjudicate/queue with every open, material, uncertain candidate. */
export function writeQueue(ctx: Context, cl: Clusters, cands: Candidate[]): QueueResult {
  if (ADJ_OUT === ADJ) for (const d of ["claimed", "out"]) mkdirSync(join(ADJ, d), { recursive: true });
  mkdirSync(join(ADJ_OUT, "queue"), { recursive: true });
  const claimedIds = new Set<string>();
  let maxShard = 0;
  let abandoned = 0;
  const claimedAt = claimTimes();
  const outs = new Set((existsSync(join(ADJ, "out")) ? readdirSync(join(ADJ, "out")) : []).map((f) => f.replace(/\.json$/, "")));
  for (const d of ["claimed", "out"]) {
    if (!existsSync(join(ADJ, d))) continue;
    for (const f of readdirSync(join(ADJ, d))) {
      maxShard = Math.max(maxShard, shardNumber(f));
      if (d !== "claimed" || !f.endsWith(".jsonl")) continue;
      const shard = f.replace(/\.jsonl$/, "");
      // A claim with no output after ABANDON_MS is treated as abandoned: requeue its items.
      if (!outs.has(shard) && Date.now() - (claimedAt.get(f) ?? 0) > ABANDON_MS) {
        abandoned++;
        continue;
      }
      for (const id of idsIn(join(ADJ, d, f))) claimedIds.add(id);
    }
  }
  for (const f of readdirSync(join(ADJ_OUT, "queue"))) if (f.endsWith(".jsonl")) rmSync(join(ADJ_OUT, "queue", f));

  const byId = new Map<string, Candidate>();
  for (const c of cands) {
    const prev = byId.get(c.id);
    if (!prev || c.p > prev.p) byId.set(c.id, c);
  }
  let decided = 0, inProgress = 0;
  const pending: Candidate[] = [];
  for (const c of byId.values()) {
    if (c.p < QUEUE_MIN || c.p >= MERGE_MIN || !c.material) continue;
    if (ctx.decisions.has(c.id)) {
      decided++;
      continue;
    }
    if (claimedIds.has(c.id)) {
      inProgress++;
      continue;
    }
    const allowSubjects = c.kind === "duplicate-subject";
    if ([[c.a, c.b], ...c.extra].some(([x, y]) => cl.conflict(x, y, allowSubjects, c.relax))) continue;
    pending.push(c);
  }
  pending.sort((x, y) => y.p - x.p || (x.id < y.id ? -1 : 1));
  let shards = 0;
  for (let i = 0; i < pending.length; i += SHARD_SIZE) {
    const name = `a${String(maxShard + 1 + shards).padStart(4, "0")}.jsonl`;
    const lines = pending.slice(i, i + SHARD_SIZE).map((c) => JSON.stringify(queueItem(ctx, cl, c)));
    writeFileSync(join(ADJ_OUT, "queue", name), lines.join("\n") + "\n");
    shards++;
  }
  return { queued: pending.length, shards, inProgress, decided, abandoned };
}

const ABANDON_MS = 3 * 3600_000;

/** When each shard was last claimed, from adjudicate/claims.log. */
function claimTimes(): Map<string, number> {
  const m = new Map<string, number>();
  const log = join(ADJ, "claims.log");
  if (!existsSync(log)) return m;
  for (const line of readFileSync(log, "utf8").split("\n")) {
    const [ts, , shard] = line.trim().split(/\s+/);
    if (ts && shard) m.set(shard, Date.parse(ts));
  }
  return m;
}
