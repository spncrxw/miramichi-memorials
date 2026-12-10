import type { MetadataRoute } from "next";
import { listSitemapEntries } from "@/lib/db";
import { siteUrl } from "@/lib/site";

// Read from D1 per request: a build-time sitemap would never see new notices.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const rows = await listSitemapEntries();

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
