import { getDashboardData } from "@/lib/data";
import { tendersFeed } from "@/lib/export/feed";
import { MECHANISM_COPY, mechanismOf } from "@/lib/mechanism";
import { parseTenderFilters } from "@/lib/search-params";
import { rawParams, siteUrl } from "@/lib/site";
import { hrefWith } from "@/lib/url";

/**
 * Feed Atom de una búsqueda (G-4): mismos parámetros que la portada; siempre las 50 más
 * recientes (se ignoran página y orden) para que el lector detecte las nuevas.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const filters = { ...parseTenderFilters(rawParams(url.searchParams)), sort: "recent" as const, page: 1, pageSize: 50 };
  // El feed de una búsqueda guardada sigue la búsqueda exacta: no cambia de criterio por su cuenta.
  const data = await getDashboardData(filters, { allowLoose: false });
  if (data.mode === "error") {
    return new Response("Feed no disponible temporalmente.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const base = siteUrl(request);
  const search = hrefWith(filters, { orden: null, porPagina: null });
  const xml = tendersFeed({
    items: data.search.items,
    siteUrl: base,
    selfUrl: `${base}/feed.xml${url.search}`,
    searchUrl: `${base}${search}`,
    subtitle: filters.q ? `Búsqueda: ${filters.q}` : MECHANISM_COPY[mechanismOf(filters)].title,
  });
  return new Response(xml, {
    headers: {
      "Content-Type": "application/atom+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
}
