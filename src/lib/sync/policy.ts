import { ChileCompraError } from "@/lib/chilecompra/errors";
import { canAttemptEnrichment, nextEnrichmentRetryAt } from "@/lib/chilecompra/retry";

export type EnrichmentStatus = "pending" | "complete" | "partial" | "failed" | "abandoned";

export type EnrichmentState = {
  external_code: string;
  enrichment_status: string;
  enrichment_attempts: number;
  created_at: string;
  last_enriched_at: string | null;
  next_enrichment_at: string | null;
  published_at: string | null;
};

/**
 * Decide si un código necesita una solicitud de detalle en esta ejecución (B-3):
 * - nunca para `abandoned`;
 * - si hay una fecha programada (cooldown, refresco de parcial o un cambio detectado por el
 *   listado `activas`), sólo cuando vence, aunque el registro esté completo;
 * - si no, cuando no está completo o su último detalle es anterior a `refreshBefore`.
 */
export function needsEnrichment(
  item: EnrichmentState | undefined,
  refreshBefore: number,
  now = new Date(),
): boolean {
  if (!item) return true;
  if (item.enrichment_status === "abandoned") return false;
  if (item.next_enrichment_at) return canAttemptEnrichment(item.next_enrichment_at, now);
  return (
    item.enrichment_status !== "complete" ||
    !item.last_enriched_at ||
    new Date(item.last_enriched_at).getTime() < refreshBefore
  );
}

/** Cobertura de campos de los detalles procesados (métrica de calidad, B-9). */
export type FieldCoverage = {
  details: number;
  closingAt: number;
  amount: number;
  region: number;
  items: number;
  keyDates: number;
};

export function emptyCoverage(): FieldCoverage {
  return { details: 0, closingAt: 0, amount: 0, region: 0, items: 0, keyDates: 0 };
}

export function addCoverage(
  coverage: FieldCoverage,
  tender: { closing_at: string | null; estimated_amount: number | null; region: string | null; items: unknown[]; key_dates: object },
): FieldCoverage {
  coverage.details += 1;
  if (tender.closing_at) coverage.closingAt += 1;
  if (tender.estimated_amount !== null) coverage.amount += 1;
  if (tender.region) coverage.region += 1;
  if (tender.items.length > 0) coverage.items += 1;
  if (Object.keys(tender.key_dates).length > 0) coverage.keyDates += 1;
  return coverage;
}

/** Porcentajes redondeados para guardar en `sync_runs.metadata`. */
export function coveragePercent(coverage: FieldCoverage): Record<string, number> | null {
  if (!coverage.details) return null;
  const pct = (value: number) => Math.round((value / coverage.details) * 1000) / 10;
  return {
    details: coverage.details,
    closingAt: pct(coverage.closingAt),
    amount: pct(coverage.amount),
    region: pct(coverage.region),
    items: pct(coverage.items),
    keyDates: pct(coverage.keyDates),
  };
}

/**
 * Estado tras un detalle fallido atribuible al código (no a la API completa). Después de
 * `maxAttempts` intentos un registro que nunca se completó pasa al estado terminal `abandoned`
 * (B-8): deja de consumir cuota y la limpieza lo elimina si nunca obtuvo FechaPublicacion.
 */
export function enrichmentFailureState(
  current: Pick<EnrichmentState, "enrichment_status" | "enrichment_attempts"> | undefined,
  maxAttempts: number,
  now = new Date(),
): { enrichment_status: EnrichmentStatus; enrichment_attempts: number; next_enrichment_at: string | null } {
  const attempts = (current?.enrichment_attempts ?? 0) + 1;
  if (current?.enrichment_status === "complete") {
    // Un detalle ya publicado conserva sus datos válidos; sólo se espacia el próximo refresco.
    return { enrichment_status: "complete", enrichment_attempts: attempts, next_enrichment_at: nextEnrichmentRetryAt(attempts, now) };
  }
  if (attempts >= maxAttempts) {
    return { enrichment_status: "abandoned", enrichment_attempts: attempts, next_enrichment_at: null };
  }
  return { enrichment_status: "failed", enrichment_attempts: attempts, next_enrichment_at: nextEnrichmentRetryAt(attempts, now) };
}

/**
 * Errores de la API o del proceso (ticket, cuota, 429, 10500, caídas 5xx) no son culpa de un
 * código puntual: no deben sumar intentos ni llevar registros válidos al estado `abandoned`.
 */
export function isSystemicError(error: unknown): boolean {
  return error instanceof ChileCompraError && error.systemic;
}

/** Un detalle sin ítems se vuelve a pedir recién después del refresco normal, no cada hora. */
export function nextRefreshForPartial(refreshHours: number, now = new Date()): string {
  return new Date(now.getTime() + refreshHours * 3_600_000).toISOString();
}

/**
 * Ordena candidatos: primero los nunca completados; entre ellos, los que menos intentos fallidos
 * acumulan (un código que ChileCompra no logra responder no debe ir siempre a la cabeza de la
 * cola) y luego los más antiguos.
 */
export function compareCandidates(
  a: string,
  b: string,
  states: Map<string, Pick<EnrichmentState, "enrichment_status" | "created_at"> & { enrichment_attempts?: number }>,
): number {
  const aState = states.get(a);
  const bState = states.get(b);
  const aPending = aState?.enrichment_status !== "complete";
  const bPending = bState?.enrichment_status !== "complete";
  const aCreated = aState?.created_at;
  const bCreated = bState?.created_at;
  return (
    Number(bPending) - Number(aPending) ||
    (aState?.enrichment_attempts ?? 0) - (bState?.enrichment_attempts ?? 0) ||
    (aCreated ? new Date(aCreated).getTime() : Number.MAX_SAFE_INTEGER) -
      (bCreated ? new Date(bCreated).getTime() : Number.MAX_SAFE_INTEGER) ||
    a.localeCompare(b)
  );
}

/**
 * Licitaciones seguidas por alguien que cerraron sin estado final (ver
 * `followed_codes_to_recheck`): van al principio de la cola, porque de ellas dependen los avisos
 * de adjudicación. Son pocas (como máximo una revisión diaria por código).
 */
export function withFollowedFirst(candidates: string[], followed: string[]): string[] {
  const first = [...new Set(followed)];
  const seen = new Set(first);
  return [...first, ...candidates.filter((code) => !seen.has(code))];
}
