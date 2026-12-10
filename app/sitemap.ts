import type { MetadataRoute } from "next";
import { listCemeteries } from "@/lib/cemetery";
import { listSitemapEntries } from "@/lib/db";
import { siteUrl } from "@/lib/site";

// Read from D1 per request: a build-time sitemap would never see new notices.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [rows, cemeteries] = await Promise.all([listSitemapEntries(), listCemeteries()]);

  return [
    {
      url: siteUrl,
      changeFrequency: "hourly",
      priority: 1,
    },
    { url: `${siteUrl}/family-tree`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${siteUrl}/cemeteries`, changeFrequency: "weekly", priority: 0.6 },
    ...cemeteries.map((c) => ({
      url: `${siteUrl}/cemetery/${c.slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
    ...rows.map((r) => ({
      url: `${siteUrl}/obituary/${r.id}`,
      lastModified: r.last_synced_at ? new Date(r.last_synced_at) : undefined,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
  ];
}
