import { getFollowedTenders } from "@/lib/data";
import { followedCalendar } from "@/lib/export/ics";
import { isTenderCode, siteUrl } from "@/lib/site";

const MAX_CODES = 100;

/**
 * Hitos futuros (cierre, fin de preguntas, visita) de las licitaciones seguidas en un solo archivo
 * .ics. Los códigos vienen del navegador; sólo se incluyen las que siguen en la ventana pública.
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("codigos") ?? "";
  if (raw.length > MAX_CODES * 41) return new Response("Demasiados códigos.", { status: 400 });
  const codes = [...new Set(raw.split(",").map((code) => code.trim().toUpperCase()).filter(isTenderCode))].slice(0, MAX_CODES);
  if (!codes.length) return new Response("Indica al menos un código válido.", { status: 400 });
  const { data, mode } = await getFollowedTenders(codes);
  if (mode === "error") return new Response("Calendario no disponible temporalmente.", { status: 503 });
  const base = siteUrl(request);
  const body = followedCalendar(data, (code) => `${base}/licitaciones/${encodeURIComponent(code)}`);
  if (!body) return new Response("Tus licitaciones seguidas no tienen fechas pendientes.", { status: 404 });
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="licitafoco-seguidas.ics"',
      "Cache-Control": "private, max-age=60",
    },
  });
}
