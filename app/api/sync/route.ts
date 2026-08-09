import { NextResponse } from "next/server";
import { isSyncRunning, lastSyncAt, runSync } from "@/lib/sync";
import { countObituaries } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    obituaries: countObituaries(),
    lastSyncAt: lastSyncAt(),
    syncRunning: isSyncRunning(),
  });
}

/** Manually trigger a refresh (the background scheduler also runs one every
 * 30 minutes). */
export async function POST() {
  const result = await runSync();
  return NextResponse.json(result);
}
