// Person nodes: one per obituary subject, one per relative mention.
import type { ExtractionRecord, ObitRow, Relative } from "./load";
import { fold, givenKeys, givenTokens, parseObituaryName, surnameKey } from "./names";
import type { Relation } from "./relations";
import { dayRange, yearOf } from "./util";

export interface PNode {
  idx: number;
  key: string; // "<obit>#subject" | "<obit>#r3"
  obit: string;
  ref: string | null;
  isSubject: boolean;
  relation: Relation; // to the obituary's subject; "self" for the subject
  relationText: string | null;
  qualifier: string | null;
  fullName: string;
  given: string | null;
  givenToks: string[];
  surname: string | null;
  maiden: string | null;
  sKeys: string[]; // surname keys (surname, maiden)
  nicknames: string[];
  sex: "M" | "F" | null;
  deceased: boolean | null;
  residence: string | null;
  spouseRef: string | null;
  viaRef: string | null;
  // subject-only facts
  birthDate: string | null;
  birthPlace: string | null;
  deathDate: string | null;
  deathPlace: string | null;
  birthYear: [number, number] | null; // plausible birth-year range
  // death-date bounds (day numbers) implied by this node, for merge consistency
  deathLo: number;
  deathHi: number;
}

export interface Obit {
  row: ObitRow;
  text: string;
  ext: ExtractionRecord | null;
  date: [number, number] | null; // when the subject died / the notice was written (day range)
  subject: PNode;
  relatives: PNode[];
  byRef: Map<string, PNode>;
}

const NEG = -1e9;
const POS = 1e9;

function obitDate(row: ObitRow, ext: ExtractionRecord | null): [number, number] | null {
  const d = dayRange(row.passing_date) ?? dayRange(ext?.data.subject.death_date) ?? dayRange(row.funeral_date);
  if (d) return d;
  const c = dayRange(row.source_created_at?.slice(0, 10));
  // A record's creation date only bounds the death from above.
  return c ? [c[0] - 730, c[1]] : null;
}

function cleanList(xs: string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const x of xs ?? []) {
    const t = x.trim();
    if (t && !out.some((o) => fold(o) === fold(t))) out.push(t);
  }
  return out;
}

export function buildObits(rows: ObitRow[], texts: Map<string, string>, exts: Map<string, ExtractionRecord>) {
  const nodes: PNode[] = [];
  const obits = new Map<string, Obit>();
  for (const row of rows) {
    const ext = exts.get(row.id) ?? null;
    const date = obitDate(row, ext);
    const parsed = parseObituaryName(row.name);
    const s = ext?.data.subject;
    const given = s ? s.given_names : parsed.given_names;
    const surname = s ? s.surname : parsed.surname;
    const maiden = s ? s.maiden_name : parsed.maiden_name;
    const birthDate = s?.birth_date ?? row.birth_date ?? null;
    const deathDate = row.passing_date ?? s?.death_date ?? null;
    const age = s?.age ?? null;
    let birthYear: [number, number] | null = null;
    const by = yearOf(birthDate);
    const dy = yearOf(deathDate) ?? (date ? new Date(date[1] * 86_400_000).getUTCFullYear() : null);
    if (by) birthYear = [by, by];
    else if (age != null && dy) birthYear = [dy - age - 1, dy - age];
    const dr = dayRange(deathDate) ?? date;
    const subject: PNode = {
      idx: nodes.length,
      key: `${row.id}#subject`,
      obit: row.id,
      ref: null,
      isSubject: true,
      relation: "self",
      relationText: null,
      qualifier: null,
      fullName: s?.full_name ?? parsed.full_name,
      given,
      givenToks: givenTokens(given),
      surname,
      maiden,
      sKeys: [...new Set([surnameKey(surname), surnameKey(maiden)].filter(Boolean))],
      nicknames: cleanList([...(s?.nicknames ?? []), ...(s ? [] : parsed.nicknames)]),
      sex: s?.sex ?? parsed.sex,
      deceased: true,
      residence: s?.residence ?? null,
      spouseRef: null,
      viaRef: null,
      birthDate,
      birthPlace: s?.birth_place ?? null,
      deathDate,
      deathPlace: s?.death_place ?? null,
      birthYear,
      deathLo: dr ? dr[0] : NEG,
      deathHi: dr ? dr[1] : POS,
    };
    nodes.push(subject);
    const obit: Obit = { row, text: texts.get(row.id) ?? "", ext, date, subject, relatives: [], byRef: new Map() };
    for (const r of ext?.data.relatives ?? []) {
      const n = mentionNode(nodes.length, row.id, r, date);
      nodes.push(n);
      obit.relatives.push(n);
      obit.byRef.set(r.ref, n);
    }
    obits.set(row.id, obit);
  }
  return { nodes, obits };
}

function mentionNode(idx: number, obit: string, r: Relative, date: [number, number] | null): PNode {
  let given = r.given_names;
  let surname = r.surname;
  if (!given && !surname && r.name) {
    const p = parseObituaryName(r.name);
    given = p.given_names ?? p.surname;
    surname = p.given_names ? p.surname : null;
  }
  // Survivors were alive when the notice was written; predeceased were not.
  let lo = NEG;
  let hi = POS;
  if (date && r.deceased === true) hi = date[1];
  if (date && r.deceased === false) lo = date[0] - 3;
  return {
    idx,
    key: `${obit}#${r.ref}`,
    obit,
    ref: r.ref,
    isSubject: false,
    relation: r.relation,
    relationText: r.relation_text,
    qualifier: r.qualifier,
    fullName: r.name,
    given,
    givenToks: givenTokens(given),
    surname,
    maiden: r.maiden_name,
    sKeys: [...new Set([surnameKey(surname), surnameKey(r.maiden_name)].filter(Boolean))],
    nicknames: cleanList(r.nicknames),
    sex: r.sex,
    deceased: r.deceased,
    residence: r.residence,
    spouseRef: r.spouse_ref,
    viaRef: r.via_ref,
    birthDate: null,
    birthPlace: null,
    deathDate: null,
    deathPlace: null,
    birthYear: null,
    deathLo: lo,
    deathHi: hi,
  };
}

/** Name-frequency key: first given name's canonical key + surname key. */
export function nameKeys(n: PNode): string[] {
  const first = n.givenToks[0];
  if (!first || n.sKeys.length === 0) return [];
  const gk = givenKeys(first)[0];
  return n.sKeys.map((s) => `${gk}|${s}`);
}
