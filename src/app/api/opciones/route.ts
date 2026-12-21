import { getFilterSuggestions } from "@/lib/data";
import type { SuggestionKind } from "@/lib/types";

const KINDS: SuggestionKind[] = ["organismo", "comuna", "categoria"];

function clean(value: string | null, max: number): string | undefined {
  const text = value?.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  return text && text.length <= max ? text : undefined;
}

/**
 * Sugerencias para los campos con muchas opciones (UX-4): organismos, comunas (dependientes de la
 * región) y categorías UNSPSC. Nunca entrega el catálogo completo: máximo 12 opciones.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const kind = KINDS.find((value) => value === params.get("tipo"));
  if (!kind) return Response.json({ error: "Tipo de sugerencia no válido." }, { status: 400 });
  const { data, mode } = await getFilterSuggestions(kind, {
    q: clean(params.get("q"), 80),
    region: clean(params.get("region"), 120),
  });
  return Response.json(
    { options: data },
    {
      status: mode === "error" ? 503 : 200,
      headers: { "Cache-Control": mode === "error" ? "no-store" : "public, max-age=60, s-maxage=900" },
    },
  );
}
