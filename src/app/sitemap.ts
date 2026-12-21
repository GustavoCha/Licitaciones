import type { MetadataRoute } from "next";

import { getSitemapEntries } from "@/lib/data";
import { siteUrl } from "@/lib/site";

export const revalidate = 3600;

/** Sitemap con la portada, la metodología y las fichas dentro de la ventana pública (SEO). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { data } = await getSitemapEntries();
  return [
    { url: base, lastModified: new Date(), changeFrequency: "hourly", priority: 1 },
    { url: `${base}/metodologia`, changeFrequency: "monthly", priority: 0.3 },
    ...data.map((entry) => ({
      url: `${base}/licitaciones/${encodeURIComponent(entry.code)}`,
      lastModified: entry.lastModified ? new Date(entry.lastModified) : undefined,
      changeFrequency: "daily" as const,
      priority: 0.6,
    })),
  ];
}
