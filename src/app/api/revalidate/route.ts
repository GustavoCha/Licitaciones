import { createHash, timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";

import { TENDERS_CACHE_TAG } from "@/lib/data";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

function sameSecret(received: string, expected: string): boolean {
  // Se comparan resúmenes de igual largo para no filtrar el largo del secreto por tiempo.
  const a = createHash("sha256").update(received).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Invalida la caché de datos tras una sincronización útil (§5.6). Sólo el ETL conoce el secreto;
 * sin REVALIDATE_SECRET configurado la ruta no existe para efectos prácticos (404).
 */
export async function POST(request: Request) {
  const secret = getEnv().REVALIDATE_SECRET;
  if (!secret) return new Response(null, { status: 404 });
  const received = request.headers.get("x-revalidate-secret") ?? "";
  if (!received || received.length > 512 || !sameSecret(received, secret)) {
    return Response.json({ revalidated: false }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  revalidateTag(TENDERS_CACHE_TAG, "max");
  return Response.json({ revalidated: true, at: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
