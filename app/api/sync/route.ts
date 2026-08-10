import { NextResponse } from "next/server";
import { isSyncRunning, lastSyncAt, runSync } from "@/lib/sync";
import { countObituaries } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    obituaries: await countObituaries(),
    lastSyncAt: await lastSyncAt(),
    syncRunning: isSyncRunning(),
  });
}

/** Manually trigger a refresh (page views and the cron also keep it fresh). */
export async function POST() {
  const result = await runSync();
  return NextResponse.json(result);
}
