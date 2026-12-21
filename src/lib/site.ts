import type { RawSearchParams } from "@/lib/search-params";

/** Código de licitación aceptado en rutas públicas (formato de Mercado Público y de la demo). */
export const TENDER_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{2,39}$/;

export function isTenderCode(value: string): boolean {
  return TENDER_CODE_PATTERN.test(value);
}

/** URL pública del sitio: SITE_URL configurada o, en su defecto, el origen de la solicitud. */
export function siteUrl(request?: Request): string {
  const configured = process.env.SITE_URL?.replace(/\/+$/, "");
  if (configured && /^https?:\/\//.test(configured)) return configured;
  if (request) return new URL(request.url).origin;
  return "http://localhost:3000";
}

/** Convierte parámetros de una solicitud al formato que valida `parseTenderFilters`. */
export function rawParams(params: URLSearchParams): RawSearchParams {
  const raw: RawSearchParams = {};
  for (const [key, value] of params) if (!(key in raw)) raw[key] = value.slice(0, 500);
  return raw;
}
