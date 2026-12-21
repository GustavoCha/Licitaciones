import { getTenderByCode } from "@/lib/data";
import { tenderCalendar } from "@/lib/export/ics";
import { isTenderCode, siteUrl } from "@/lib/site";

/** Fechas de una licitación para agregar al calendario (L-1, G-5), con aviso de plazos. */
export async function GET(request: Request, ctx: RouteContext<"/licitaciones/[codigo]/calendario.ics">) {
  const { codigo } = await ctx.params;
  const code = decodeURIComponent(codigo).toUpperCase();
  if (!isTenderCode(code)) return new Response("Código no válido.", { status: 400 });
  const { tender, mode } = await getTenderByCode(code);
  if (mode === "error") return new Response("Calendario no disponible temporalmente.", { status: 503 });
  if (!tender) return new Response("Licitación no encontrada en la ventana de 7 días.", { status: 404 });
  const calendar = tenderCalendar(tender, `${siteUrl(request)}/licitaciones/${encodeURIComponent(tender.externalCode)}`);
  if (!calendar) return new Response("Esta licitación no informa fechas para agendar.", { status: 404 });
  return new Response(calendar, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="licitacion-${tender.externalCode}.ics"`,
      "Cache-Control": "public, max-age=300, s-maxage=600",
    },
  });
}
