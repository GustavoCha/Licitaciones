import { getFollowedTenders } from "@/lib/data";
import { isTenderCode } from "@/lib/site";

/** Máximo de licitaciones seguidas por navegador (también impuesto en SQL). */
const MAX_CODES = 100;

/**
 * Licitaciones seguidas (G-1). Los códigos viven en el navegador (sin cuentas); esta ruta sólo
 * entrega las que siguen dentro de la ventana pública de 7 días.
 */
export async function GET(request: Request) {
  const raw = new URL(request.url).searchParams.get("codigos") ?? "";
  if (raw.length > MAX_CODES * 41) return Response.json({ error: "Demasiados códigos." }, { status: 400 });
  const codes = [...new Set(raw.split(",").map((code) => code.trim().toUpperCase()).filter(isTenderCode))].slice(0, MAX_CODES);
  const { data, mode, incidentId } = await getFollowedTenders(codes);
  if (mode === "error") {
    return Response.json(
      { error: "No pudimos consultar tus licitaciones seguidas.", incidentId: incidentId ?? null },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  return Response.json({ items: data, mode }, { headers: { "Cache-Control": "private, max-age=60" } });
}
