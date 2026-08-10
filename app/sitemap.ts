import type { MetadataRoute } from "next";
import { getDb } from "@/lib/db";
import { siteUrl } from "@/lib/site";

export const revalidate = 86400; // refresh daily as new notices arrive

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const db = await getDb();
  const rows = (
    await db.execute(
      "SELECT id, last_synced_at FROM obituaries ORDER BY COALESCE(passing_date, substr(source_created_at,1,10)) DESC"
    )
  ).rows as unknown as { id: string; last_synced_at: string }[];

  return [
    {
      url: siteUrl,
      changeFrequency: "hourly",
      priority: 1,
    },
    ...rows.map((r) => ({
      url: `${siteUrl}/obituary/${r.id}`,
      lastModified: r.last_synced_at ? new Date(r.last_synced_at) : undefined,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
