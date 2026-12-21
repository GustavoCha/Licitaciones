import { getExportRows } from "@/lib/data";
import { EXPORT_MAX_ROWS, toCsv } from "@/lib/export/csv";
import { parseTenderFilters } from "@/lib/search-params";
import { rawParams } from "@/lib/site";
import { santiagoDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

/**
 * Exportación CSV de la búsqueda actual (G-6): mismos filtros validados que la portada, máximo
 * 1.000 filas, celdas protegidas contra inyección de fórmulas y sin columnas internas.
 */
export async function GET(request: Request) {
  const filters = parseTenderFilters(rawParams(new URL(request.url).searchParams));
  const { data, mode, incidentId } = await getExportRows({ ...filters, page: 1, pageSize: EXPORT_MAX_ROWS });
  if (mode === "error" || mode === "unconfigured") {
    return Response.json(
      { error: "No pudimos generar la exportación en este momento.", incidentId: incidentId ?? null },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return new Response(toCsv(data.rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="licitafoco-${santiagoDateKey()}.csv"`,
      "Cache-Control": "private, no-store",
      "X-Total-Count": String(data.total),
      "X-Export-Truncated": String(data.total > EXPORT_MAX_ROWS),
    },
  });
}
