import { NextResponse, type NextRequest } from "next/server";
import { TREE_BATCH, getTreeFamilies } from "@/lib/family";

export const dynamic = "force-dynamic";

const ID = /^p_[a-z0-9_]{2,40}$/;

/**
 * GET /api/tree?ids=p_…,p_… — the immediate family of up to TREE_BATCH
 * people, for the expandable tree's arrows. Public data, briefly cached.
 */
export async function GET(req: NextRequest) {
  const ids = (req.nextUrl.searchParams.get("ids") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => ID.test(s));
  if (ids.length === 0 || ids.length > TREE_BATCH) {
    return NextResponse.json(
      { error: `ids: 1–${TREE_BATCH} person ids, comma-separated` },
      { status: 400 }
    );
  }
  const chunk = await getTreeFamilies(ids);
  return NextResponse.json(chunk, {
    headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
  });
}
