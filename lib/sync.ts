import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  applyEnrichment,
  countObituaries,
  deleteObituary,
  getObituariesByIds,
  getSyncState,
  run,
  rowsNeedingEnrichment,
  setSyncState,
  upsertObituaries,
  type ObituaryRow,
  type UpsertObituary,
} from "@/lib/db";
import { storePortraits } from "@/lib/portraits";
import { mcgPrivateRecords, mcgRecords, MCG_CUSTOMERS, type McgPrivateRecord } from "@/lib/sources/mcg";
import { tukiosRecords } from "@/lib/sources/tukios";
import { yorkPages } from "@/lib/sources/york";
import {
  ADAMS_ENRICH_SINCE,
  ADAMS_FIRST_YM,
  AdamsBlockedError,
  adamsDetail,
  adamsMonthListings,
  matchListings,
  nameScore,
  parseName,
  shiftYm,
  slugFromUrl,
  type AdamsDetail,
  type AdamsListing,
  type MatchRow,
} from "@/lib/sources/adams-cfs";

export interface SyncResult {
  mode: "full" | "incremental";
  added: number;
  updated: number;
  removed: number;
  enriched: number;
  portraits: number;
  scanned: number;
  startedAt: string;
  finishedAt: string;
  errors: string[];
  /** Progress and decisions worth a human glance (the CLI prints them). */
  notes: string[];
}

/** During incremental syncs, always re-check at least this many newest pages
 * (catches edits to recently posted obituaries), then stop once a page
 * contains nothing new. */
const MIN_INCREMENTAL_PAGES = 3;

declare global {
  var __memorialsSyncPromise: Promise<SyncResult> | null | undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pause between requests to one funeral home's site: under 2 per second. */
const POLITE_MS = 550;

type Mode = "full" | "incremental";
type Removal = { id: string; obituary: null };

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Read rows straight from D1 (lib/db.ts has no general-purpose reader). */
async function query<T>(sql: string, args: (string | number | null)[] = []): Promise<T[]> {
  const { env } = await getCloudflareContext({ async: true });
  const res = await env.DB.prepare(sql)
    .bind(...args)
    .all<T>();
  return res.results;
}

/** Delete a row; 1 if it existed. (D1's change count includes the FTS
 * triggers' writes, so it can't be summed as rows.) */
async function removeRow(id: string): Promise<number> {
  return (await deleteObituary(id)) > 0 ? 1 : 0;
}

async function deleteMany(ids: string[], result: SyncResult) {
  for (const id of ids) result.removed += await removeRow(id);
}

async function syncPagedFeed(
  pages: AsyncGenerator<(UpsertObituary | Removal)[]>,
  mode: Mode,
  result: SyncResult
) {
  let pageIndex = 0;
  for await (const page of pages) {
    const toUpsert: UpsertObituary[] = [];
    for (const rec of page) {
      result.scanned++;
      if ("obituary" in rec && rec.obituary === null) {
        // Flagged private/unpublished at the source — drop our cached copy.
        result.removed += await removeRow(rec.id);
        continue;
      }
      toUpsert.push(rec as UpsertObituary);
    }
    const batch = await upsertObituaries(toUpsert);
    result.added += batch.added;
    result.updated += batch.updated;
    pageIndex++;
    if (mode === "incremental" && pageIndex >= MIN_INCREMENTAL_PAGES && batch.added === 0) {
      break;
    }
  }
}

const ADAMS_ID = 1487;
const ADAMS_HOME = MCG_CUSTOMERS[ADAMS_ID].name;

/**
 * Text scraped from a funeral home's own site outranks the feed's: Adams'
 * feed records often carry a one-line stub ("Funeral arrangements…") that
 * upsertObituaries would otherwise write over the full obituary (it only
 * protects enriched text from an *empty* feed body). Drop the incoming body
 * unless it is at least as long as the enriched one.
 */
async function keepEnrichedText(records: UpsertObituary[]): Promise<void> {
  const existing = await getObituariesByIds(records.map((r) => r.id));
  for (const r of records) {
    const prev = existing.get(r.id);
    if (!prev?.enriched_at || prev.enrich_status !== "done") continue;
    if ((r.body_text ?? "").length < (prev.body_text ?? "").length) {
      r.body_html = null;
      r.body_text = null;
    }
  }
}

async function syncMcg(mode: Mode, result: SyncResult) {
  // Ids the feed still carries per customer, to spot records deleted at the
  // source; only a complete (full) pass can tell.
  const seen = new Map<number, Set<string>>();
  async function* pages() {
    for await (const page of mcgRecords(400)) {
      for (const r of page) {
        (seen.get(r.customerId) ?? seen.set(r.customerId, new Set()).get(r.customerId)!).add(r.id);
      }
      await keepEnrichedText(page.flatMap((r) => (r.obituary ? [r.obituary] : [])));
      yield page.map((r) => (r.obituary ? r.obituary : { id: r.id, obituary: null as null }));
    }
  }
  await syncPagedFeed(pages(), mode, result);
  if (mode !== "full") return;

  // Adams rows whose feed record is gone (MCG deletes a notice it re-posted
  // under a new id, e.g. mcg-54173 → mcg-54174). Jardine is left as is, only
  // counted.
  for (const [customerId, home] of [[ADAMS_ID, ADAMS_HOME], [16630, MCG_CUSTOMERS[16630].name]] as const) {
    const ids = seen.get(customerId) ?? new Set<string>();
    const rows = await query<{ id: string }>(
      "SELECT id FROM obituaries WHERE source = 'mcg' AND funeral_home = ?",
      [home]
    );
    const gone = rows.map((r) => r.id).filter((id) => !ids.has(id));
    if (gone.length === 0) continue;
    if (customerId !== ADAMS_ID) {
      result.notes.push(`mcg: ${gone.length} ${home} rows no longer in the feed (kept): ${gone.slice(0, 20).join(", ")}`);
      continue;
    }
    // A partial feed must not empty the table.
    if (ids.size < rows.length * 0.9) {
      result.errors.push(`mcg: feed listed only ${ids.size} of ${rows.length} ${home} rows; not removing ${gone.length}`);
      continue;
    }
    result.notes.push(`mcg: removing ${gone.length} ${home} rows gone from the feed: ${gone.join(", ")}`);
    await deleteMany(gone, result);
  }
}

/** Remove whatever MCG currently flags private, however old (one request). */
async function purgeMcgPrivate(result: SyncResult): Promise<McgPrivateRecord[]> {
  const records = await mcgPrivateRecords();
  const present = await getObituariesByIds(records.map((r) => r.id));
  for (const id of present.keys()) {
    result.notes.push(`mcg: removing ${id}, now private at the source`);
    result.removed += await removeRow(id);
  }
  return records;
}

async function syncTukios(mode: Mode, result: SyncResult) {
  await syncPagedFeed(tukiosRecords(400), mode, result);
}

async function syncYork(mode: Mode, result: SyncResult) {
  const kept = new Set<string>();
  let total = 0;
  async function* pages() {
    for await (const page of yorkPages()) {
      total += page.scanned;
      result.scanned += page.scanned - page.records.length; // the rest syncPagedFeed counts
      // The API has no posting time; keep the one an earlier source gave.
      const existing = await getObituariesByIds(page.records.map((r) => r.id));
      for (const r of page.records) {
        kept.add(r.id);
        r.source_created_at ??= existing.get(r.id)?.source_created_at ?? null;
      }
      yield page.records;
    }
  }
  await syncPagedFeed(pages(), mode, result);
  if (mode !== "full") return;

  // Rows gone from the archive, or no longer counted as Miramichi Valley.
  const rows = await query<{ id: string }>("SELECT id FROM obituaries WHERE source = 'york'");
  const gone = rows.map((r) => r.id).filter((id) => !kept.has(id));
  if (gone.length === 0) return;
  if (total < 1000) {
    result.errors.push(`york: archive listed only ${total} notices; not removing ${gone.length}`);
    return;
  }
  result.notes.push(`york: removing ${gone.length} rows not in the archive (or not Miramichi Valley): ${gone.join(", ")}`);
  await deleteMany(gone, result);
}

// ---------------------------------------------------------------------------
// Adams: full text from adamsfh.ca

/** Bump when the name matcher changes, so rows it missed get one more try. */
const ADAMS_MATCHER_VERSION = "2";

interface AdamsRow {
  id: string;
  name: string;
  passing_date: string | null;
  source_created_at: string | null;
  source_url: string | null;
  image_url: string | null;
  enrich_status: string | null;
  text_len: number;
}

/** Text of 40+ characters counts as an obituary (as rowsNeedingEnrichment
 * has it), but many Adams feed records carry only a line about the vigil or
 * the interment: those are refilled from the site when its page says more. */
const STUB_CHARS = 300;
const hasText = (r: AdamsRow) => r.text_len >= 40;
const needsFill = (r: AdamsRow) => !hasText(r) || (r.enrich_status !== "done" && r.text_len < STUB_CHARS);

function effectiveDate(row: Pick<ObituaryRow, "passing_date" | "source_created_at">): string | null {
  return row.passing_date ?? row.source_created_at?.slice(0, 10) ?? null;
}

function ymOf(date: string | null): string | null {
  return date ? date.slice(0, 7).replace("-", "") : null;
}

function currentYm(): string {
  return ymOf(new Date().toLocaleDateString("en-CA", { timeZone: "America/Moncton" }))!;
}

function monthsBetween(a: string, b: string): number {
  return Math.abs(Number(a.slice(0, 4)) * 12 + Number(a.slice(4)) - (Number(b.slice(0, 4)) * 12 + Number(b.slice(4))));
}

function daysBetween(a: string, b: string): number {
  return Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
}

/**
 * Fill in full obituary text for Adams rows whose feed record only carried the
 * announcement, by scraping adamsfh.ca (month listing → detail page), and add
 * the notices the site has but the feed never carried (`adams-<slug>`).
 *
 * Incremental runs stay small: up to 40 rows from their newest 3 months, plus
 * one pass over the month two back for site-only notices (by then the feed
 * has had time to catch up). `full` sweeps every month since 2012 and retries
 * every row still missing text.
 */
async function enrichAdams(
  mode: Mode,
  result: SyncResult,
  /** null when the private list couldn't be fetched: then add nothing new. */
  privateRecords: McgPrivateRecord[] | null
) {
  // 1. Which rows to fill.
  const versionKey = "adams_matcher_version";
  if (mode === "full" || (await getSyncState(versionKey)) !== ADAMS_MATCHER_VERSION) {
    const where = `funeral_home = ? AND enrich_status = 'notfound'
         AND (body_text IS NULL OR length(body_text) < 40)`;
    const [{ n }] = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM obituaries WHERE ${where}`, [ADAMS_HOME]);
    await run(`UPDATE obituaries SET enrich_status = NULL WHERE ${where}`, [ADAMS_HOME]);
    if (n) result.notes.push(`adams: retrying ${n} rows marked notfound`);
    await setSyncState(versionKey, ADAMS_MATCHER_VERSION);
  }
  const targets = new Set(
    (await rowsNeedingEnrichment(ADAMS_HOME, ADAMS_ENRICH_SINCE, mode === "full" ? 100_000 : 40)).map(
      (r) => r.id
    )
  );

  const all = await query<AdamsRow>(
    `SELECT id, name, passing_date, source_created_at, source_url, image_url, enrich_status,
            COALESCE(length(body_text), 0) AS text_len
     FROM obituaries WHERE funeral_home = ?`,
    [ADAMS_HOME]
  );
  const byId = new Map(all.map((r) => [r.id, r]));
  const ymById = new Map(all.map((r) => [r.id, ymOf(effectiveDate(r))]));

  // 2. Which months to list.
  const now = currentYm();
  const discoveryKey = "adams_discovered_ym";
  const months = new Set<string>();
  let discovery: (ym: string) => boolean;
  if (mode === "full") {
    for (let ym = ADAMS_FIRST_YM; ym <= now; ym = shiftYm(ym, 1)) months.add(ym);
    discovery = (ym) => ym <= now;
  } else {
    const targetMonths = [...new Set([...targets].map((id) => ymById.get(id)).filter(Boolean) as string[])]
      .sort()
      .reverse()
      .slice(0, 3);
    for (const id of [...targets]) if (!targetMonths.includes(ymById.get(id) ?? "")) targets.delete(id);
    for (const ym of targetMonths) for (const d of [-1, 0, 1]) months.add(shiftYm(ym, d));
    const settled = shiftYm(now, -2);
    const done = await getSyncState(discoveryKey);
    if (!done || done < settled) months.add(settled);
    discovery = (ym) => ym === settled && (!done || done < settled);
  }
  if (targets.size === 0 && ![...months].some(discovery)) return;

  const listings = new Map<string, AdamsListing[]>();
  try {
    for (const ym of [...months].sort().reverse()) {
      if (ym < ADAMS_FIRST_YM || ym > now) continue;
      listings.set(ym, await adamsMonthListings(ym));
      await sleep(POLITE_MS);
    }
  } catch (e) {
    // Blocked or down: try again next run rather than marking rows notfound.
    result.errors.push(`adams-enrich: ${errorText(e)}`);
    return;
  }
  const listed = [...listings.keys()];
  const inRange = (ym: string | null | undefined) =>
    !!ym && listed.some((l) => monthsBetween(l, ym) <= 2);

  // 3. Pair feed rows with listings (site-only rows aren't candidates: a feed
  // record that turns up later takes over their listing, see below).
  const feedRows: MatchRow[] = all
    .filter((r) => !r.id.startsWith("adams-") && inRange(ymById.get(r.id)))
    .map((r) => ({ id: r.id, name: r.name, ym: ymById.get(r.id) ?? null, slug: slugFromUrl(r.source_url) }));
  const { matches, unmatched } = matchListings(feedRows, listings);

  const details = new Map<string, AdamsDetail>();
  async function detail(slug: string): Promise<AdamsDetail> {
    if (!details.has(slug)) {
      details.set(slug, await adamsDetail(slug));
      await sleep(POLITE_MS);
    }
    return details.get(slug)!;
  }
  let failures = 0;
  const fail = (what: string, e: unknown) => {
    result.errors.push(`adams-enrich ${what}: ${errorText(e)}`);
    if (e instanceof AdamsBlockedError || ++failures > 20) throw e; // site trouble — stop
  };

  /** `replace`: the row's text is someone else's, take the page whatever its length. */
  async function fill(row: AdamsRow, listing: AdamsListing, replace = false): Promise<boolean> {
    const d = await detail(listing.slug);
    if (!d.bodyText || d.bodyText.length < 40) return false;
    if (!replace && d.bodyText.length <= row.text_len) return false; // a stub the page doesn't improve on
    await applyEnrichment(
      row.id,
      {
        body_html: d.bodyHtml,
        body_text: d.bodyText,
        source_url: d.url,
        image_url: row.image_url ? null : (listing.imageUrl ?? d.imageUrl),
        birth_date: d.birthDate,
      },
      "done"
    );
    row.text_len = d.bodyText.length;
    row.enrich_status = "done";
    row.source_url = d.url;
    result.enriched++;
    return true;
  }

  const siteOnly = new Map(all.filter((r) => r.id.startsWith("adams-")).map((r) => [r.id.slice(6).toLowerCase(), r]));
  const attached = new Set<string>();

  try {
    for (const row of all) {
      const m = matches.get(row.id);
      if (!m) continue;
      attached.add(m.listing.slug.toLowerCase());
      const current = slugFromUrl(row.source_url);
      // Text attached to the wrong page by an older matcher: another row now
      // owns that page and this one matched its own.
      const misattached =
        hasText(row) && current && current.toLowerCase() !== m.listing.slug.toLowerCase() && m.score >= 2 &&
        all.some((o) => o.id !== row.id && matches.get(o.id)?.listing.slug.toLowerCase() === current.toLowerCase());
      if (needsFill(row) || misattached) {
        try {
          if (await fill(row, m.listing, !!misattached)) {
            if (misattached) result.notes.push(`adams: ${row.id} re-filled from ${m.listing.slug} (had ${current})`);
          } else if (targets.has(row.id) && !hasText(row)) {
            await applyEnrichment(row.id, { body_html: null, body_text: null }, "notfound");
          }
        } catch (e) {
          fail(row.id, e);
        }
      }
      // A site-only copy of this notice is now redundant.
      const dup = siteOnly.get(m.listing.slug.toLowerCase());
      if (dup) {
        result.notes.push(`adams: ${dup.id} replaced by feed row ${row.id}`);
        result.removed += await removeRow(dup.id);
        siteOnly.delete(m.listing.slug.toLowerCase());
      }
    }

    // 4. Listings no row claimed by name. The detail page has the full name
    // ("T. Paul Thompson" behind a "T. Thompson" listing) and the dates, which
    // settle most of them; the rest are notices the feed never carried.
    const privateAdams = privateRecords?.filter((p) => p.customerId === ADAMS_ID) ?? null;
    const owned = new Set<string>();
    const free = (r: AdamsRow) => !r.id.startsWith("adams-") && !matches.has(r.id) && !owned.has(r.id);
    for (const { listing, ym } of unmatched) {
      const key = listing.slug.toLowerCase();
      if (attached.has(key)) continue;
      const labelName = parseName(listing.name, listing.slug);
      const near = all.filter((r) => {
        const rym = ymById.get(r.id);
        return free(r) && rym && monthsBetween(rym, ym) <= 2 && nameScore(parseName(r.name), labelName, true) > 0;
      });
      const surnameNear = all.filter((r) => {
        const rym = ymById.get(r.id);
        return free(r) && rym && monthsBetween(rym, ym) <= 2 &&
          parseName(r.name).surname.some((s) => labelName.surname.includes(s));
      });
      const wanted = discovery(ym) || [...near, ...surnameNear].some((r) => targets.has(r.id) || needsFill(r));
      if (!wanted) continue;

      let d: AdamsDetail;
      try {
        d = await detail(listing.slug);
      } catch (e) {
        fail(listing.slug, e);
        continue;
      }
      const pageName = parseName(d.name ?? listing.name, listing.slug);
      const candidates = [...new Set([...near, ...surnameNear])];
      const sameDay = (r: AdamsRow) =>
        !!r.passing_date && !!d.passingDate && daysBetween(r.passing_date, d.passingDate) <= 1;
      const owner =
        candidates.find((r) => sameDay(r) && nameScore(parseName(r.name), pageName, true) > 0) ??
        candidates.find(
          (r) => (!r.passing_date || !d.passingDate) && nameScore(parseName(r.name), pageName) >= 2
        );
      if (owner) {
        attached.add(key);
        owned.add(owner.id);
        if (needsFill(owner)) {
          try {
            if (await fill(owner, listing)) result.notes.push(`adams: ${owner.id} "${owner.name}" filled from ${listing.slug} (page name and date)`);
          } catch (e) {
            fail(owner.id, e);
          }
        }
        const dup = siteOnly.get(key);
        if (dup) {
          result.removed += await removeRow(dup.id);
          siteOnly.delete(key);
        }
        continue;
      }

      if (!discovery(ym)) continue;
      if (candidates.some((r) => nameScore(parseName(r.name), pageName, true) > 0)) {
        result.notes.push(
          `adams: ${listing.slug} looks like ${candidates.map((r) => `${r.id} "${r.name}"`).join(", ")} but the dates differ; skipped`
        );
        continue;
      }
      if (!privateAdams) continue; // can't rule out a withdrawn notice
      if (privateAdams.some((p) => nameScore(parseName(p.name), pageName) > 0)) {
        result.notes.push(`adams: ${listing.slug} is private in the feed; not published`);
        continue;
      }
      if (!d.name || !d.bodyText || d.bodyText.length < 40) continue;
      const rec: UpsertObituary = {
        id: `adams-${listing.slug}`,
        source: "adams",
        source_id: listing.slug,
        name: d.name,
        funeral_home: ADAMS_HOME,
        image_url: d.imageUrl ?? listing.imageUrl,
        body_html: d.bodyHtml,
        body_text: d.bodyText,
        birth_date: d.birthDate,
        passing_date: d.passingDate,
        funeral_date: null,
        funeral_time: null,
        service_location: null,
        resting: null,
        visitation: null,
        source_url: d.url,
        source_created_at: d.publishedAt,
      };
      const batch = await upsertObituaries([rec]);
      result.added += batch.added;
      result.updated += batch.updated;
      if (batch.added) result.notes.push(`adams: added site-only ${rec.id} "${rec.name}"`);
    }

    // 5. Rows still without a page.
    for (const id of targets) {
      const row = byId.get(id);
      if (row && !hasText(row) && !matches.has(id) && !owned.has(id)) {
        await applyEnrichment(id, { body_html: null, body_text: null }, "notfound");
      }
    }
    if (mode === "incremental" && [...months].some(discovery)) {
      await setSyncState(discoveryKey, shiftYm(now, -2));
    }
  } catch (e) {
    if (!(e instanceof AdamsBlockedError) && failures <= 20) throw e;
  }
}

/** Copy new portraits into Cloudflare Images (see lib/portraits.ts). Skipped
 * where there is no Images binding (the local CLI runner). */
async function syncPortraits(mode: Mode, result: SyncResult) {
  const { env } = await getCloudflareContext({ async: true });
  if (!(env as { IMAGES?: unknown }).IMAGES) {
    result.notes.push("portraits: no IMAGES binding here; left for the deployed cron");
    return;
  }
  const r = await storePortraits(mode === "full" ? 2000 : 60, mode === "full");
  result.portraits += r.stored;
  result.errors.push(...r.errors.slice(0, 10).map((e) => `portraits ${e}`));
}

/** Steps a sync can be limited to (`runSync({ only })`). */
export type SyncStep = "mcg" | "mcg-private" | "tukios" | "york" | "adams-enrich" | "portraits";

async function runSyncInner(forceFull: boolean, only?: SyncStep[]): Promise<SyncResult> {
  const mode: "full" | "incremental" =
    forceFull || (await countObituaries()) === 0 ? "full" : "incremental";

  const result: SyncResult = {
    mode,
    added: 0,
    updated: 0,
    removed: 0,
    enriched: 0,
    portraits: 0,
    scanned: 0,
    startedAt: new Date().toISOString(),
    finishedAt: "",
    errors: [],
    notes: [],
  };

  // A partial run is logged as such ("incremental:adams-enrich") and doesn't
  // count as a sync for the cron's staleness check.
  const logRes = await run("INSERT INTO sync_log (started_at, mode) VALUES (?, ?)", [
    result.startedAt,
    only ? `${mode}:${only.join(",")}` : mode,
  ]);
  const logId = Number(logRes.lastInsertRowid);

  let privateRecords: McgPrivateRecord[] | null = null;
  const allSteps: [SyncStep, () => Promise<void>][] = [
    ["mcg", () => syncMcg(mode, result)],
    ["mcg-private", async () => void (privateRecords = await purgeMcgPrivate(result))],
    ["tukios", () => syncTukios(mode, result)],
    ["york", () => syncYork(mode, result)],
    ["adams-enrich", () => enrichAdams(mode, result, privateRecords)],
    ["portraits", () => syncPortraits(mode, result)],
  ];
  const steps = only ? allSteps.filter(([name]) => only.includes(name)) : allSteps;
  let failures = 0;
  for (const [name, step] of steps) {
    try {
      await step();
    } catch (e) {
      failures++;
      result.errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  result.finishedAt = new Date().toISOString();
  try {
    await run(
      "UPDATE sync_log SET finished_at = ?, added = ?, updated = ?, error = ? WHERE id = ?",
      [
        result.finishedAt,
        result.added,
        result.updated,
        result.errors.join("; ").slice(0, 2000) || null,
        logId,
      ]
    );
    if (!only && failures < steps.length) {
      await setSyncState("last_sync_at", result.finishedAt);
      if (mode === "full") await setSyncState("last_full_sync_at", result.finishedAt);
    }
  } catch (e) {
    // Bookkeeping must never take down a completed sync.
    result.errors.push(`bookkeeping: ${e instanceof Error ? e.message : String(e)}`);
  }
  return result;
}

/** Run a sync. Concurrent calls share the same in-flight run. */
export function runSync(
  opts: { forceFull?: boolean; only?: SyncStep[] } = {}
): Promise<SyncResult> {
  if (globalThis.__memorialsSyncPromise) return globalThis.__memorialsSyncPromise;
  const p = runSyncInner(opts.forceFull ?? false, opts.only).finally(() => {
    globalThis.__memorialsSyncPromise = null;
  });
  globalThis.__memorialsSyncPromise = p;
  return p;
}

export function isSyncRunning(): boolean {
  return !!globalThis.__memorialsSyncPromise;
}

export function lastSyncAt(): Promise<string | null> {
  return getSyncState("last_sync_at");
}

export const SYNC_STALE_MS = 30 * 60 * 1000; // re-fetch every 30 minutes

export async function isStale(): Promise<boolean> {
  const last = await lastSyncAt();
  if (!last) return true;
  return Date.now() - new Date(last).getTime() > SYNC_STALE_MS;
}

/** Sync only if the cache is stale; used by the cron (/api/cron). */
export async function syncIfStale(): Promise<SyncResult | null> {
  if (isSyncRunning() || !(await isStale())) return null;
  return runSync();
}
