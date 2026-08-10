import { NextResponse } from "next/server";
import { syncIfStale } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel Cron target (crons issue GET requests). Idempotent and
 * staleness-guarded, so stray hits are harmless. */
export async function GET() {
  const result = await syncIfStale();
  return NextResponse.json(
    result ?? { skipped: true, reason: "cache is fresh or a sync is already running" }
  );
}
