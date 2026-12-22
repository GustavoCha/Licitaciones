import type { SupabaseClient } from "@supabase/supabase-js";

import { MECHANISM_COPY, mechanismOf } from "@/lib/mechanism";
import { anyWordQuery, expandSearch } from "@/lib/search-query";
import type {
  DashboardMetrics,
  ExportRow,
  FilterOption,
  FilterOptions,
  MechanismValue,
  RecentEvent,
  SearchFacets,
  SimilarTender,
  SuggestionKind,
  SyncStatus,
  Tender,
  TenderEvent,
  TenderFilters,
  TenderItem,
  TenderSearchResult,
} from "@/lib/types";

type JsonRecord = Record<string, unknown>;

/** Error técnico de la capa de datos. Su mensaje se registra en el servidor, nunca se muestra. */
export class DataAccessError extends Error {
  constructor(
    readonly context: string,
    readonly detail: string,
  ) {
    super(`${context}: ${detail}`);
    this.name = "DataAccessError";
  }
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function asArray(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object") : [];
}

function asVisibility(value: unknown): 0 | 1 | null {
  const number = asNumber(value);
  return number === 0 ? 0 : number === 1 ? 1 : null;
}

function asObject(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonRecord) : null;
}

const EVENT_KINDS = new Set([
  "closing_extended",
  "closing_changed",
  "status_changed",
  "amount_changed",
  "items_changed",
  "awarded",
  "revoked",
]);

function mapEvent(row: JsonRecord): TenderEvent | null {
  const kind = asString(row.kind);
  if (!kind || !EVENT_KINDS.has(kind)) return null;
  return {
    kind: kind as TenderEvent["kind"],
    field: asString(row.field),
    oldValue: asString(row.old_value),
    newValue: asString(row.new_value),
    detectedAt: String(row.detected_at ?? ""),
    source: String(row.source ?? ""),
  };
}

function mapRecentEvent(row: JsonRecord): RecentEvent | null {
  const kind = asString(row.kind);
  if (!kind || !EVENT_KINDS.has(kind)) return null;
  return { kind: kind as RecentEvent["kind"], detectedAt: String(row.detected_at ?? "") };
}

function mapItem(row: JsonRecord): TenderItem {
  const category = row.category && typeof row.category === "object" ? (row.category as JsonRecord) : null;
  return {
    id: String(row.id ?? ""),
    externalItemCode: asString(row.external_item_code),
    productCode: asString(row.product_code),
    category: category
      ? { code: String(category.code ?? ""), name: String(category.name ?? "Sin nombre") }
      : null,
    productName: String(row.product_name ?? "Producto o servicio sin nombre"),
    description: asString(row.description),
    quantity: asNumber(row.quantity),
    unitOfMeasure: asString(row.unit_of_measure),
  };
}

export function mapTender(row: JsonRecord): Tender {
  const rubrics = asArray(row.rubrics).map((rubric) => ({
    slug: String(rubric.slug ?? ""),
    name: String(rubric.name ?? "Sin clasificar"),
    matchedCode: asString(rubric.matched_code),
  }));
  const categories = asArray(row.categories).map((category) => ({
    code: String(category.code ?? ""),
    name: String(category.name ?? "Sin nombre"),
  }));
  return {
    id: String(row.id ?? ""),
    externalCode: String(row.external_code ?? ""),
    title: String(row.title ?? "Licitación sin nombre"),
    description: asString(row.description),
    status: String(row.status ?? "Sin estado"),
    statusCode: asNumber(row.status_code),
    tenderType: asString(row.tender_type),
    organizationCode: asString(row.organization_code),
    organizationName: asString(row.organization_name),
    region: asString(row.region),
    commune: asString(row.commune),
    publishedAt: String(row.published_at ?? ""),
    closingAt: asString(row.closing_at),
    estimatedAmount: asNumber(row.estimated_amount),
    amountVisibility: asVisibility(row.amount_visibility),
    currency: asString(row.currency),
    officialUrl: asString(row.official_url),
    enrichmentStatus: (asString(row.enrichment_status) ?? "pending") as Tender["enrichmentStatus"],
    rubrics,
    categories,
    items: asArray(row.items).map(mapItem),
    lastSyncedAt: String(row.last_synced_at ?? row.updated_at ?? ""),
    firstSeenAt: asString(row.first_seen_at),
    keyDates: (asObject(row.key_dates) ?? {}) as Tender["keyDates"],
    conditions: (asObject(row.conditions) ?? {}) as Tender["conditions"],
    award: asObject(row.award) as Tender["award"],
    events: asArray(row.events).map(mapEvent).filter((event): event is TenderEvent => event !== null),
    recentEvents: asArray(row.recent_events)
      .map(mapRecentEvent)
      .filter((event): event is RecentEvent => event !== null),
    snippet: asString(row.snippet),
    matchedFields: Array.isArray(row.matched_fields)
      ? row.matched_fields.filter((field): field is string => typeof field === "string")
      : [],
    rank: asNumber(row.rank),
  };
}

function fail(context: string, message: string): never {
  throw new DataAccessError(context, message);
}

/**
 * Parámetros comunes de búsqueda, exportación y facetas (mismos filtros, misma semántica SQL).
 * `p_q_alt` lleva las variantes con sinónimos; con `match: "any"` el texto pasa a "alguna de las
 * palabras" y las variantes siguen exigiendo todas las suyas. Sin variantes no se envía: así una
 * búsqueda simple funciona igual contra una base sin la migración 0008.
 */
export function filterArgs(filters: TenderFilters) {
  const variants = expandSearch(filters.q).variants;
  const q = filters.match === "any" ? (anyWordQuery(filters.q) ?? filters.q) : filters.q;
  return {
    p_q: q ?? null,
    ...(variants.length ? { p_q_alt: variants } : {}),
    p_code: filters.code ?? null,
    p_rubric: filters.rubric ?? null,
    p_category: filters.category ?? null,
    p_region: filters.region ?? null,
    p_commune: filters.commune ?? null,
    p_organization: filters.organization ?? null,
    p_status: filters.status ?? null,
    p_min_amount: filters.minAmount ?? null,
    p_max_amount: filters.maxAmount ?? null,
    p_currency: filters.currency ?? null,
    p_tender_type: filters.tenderType ?? null,
    p_published_from: filters.publishedFrom,
    p_published_to: filters.publishedTo,
    p_closing_from: filters.closingFrom ?? null,
    p_closing_to: filters.closingTo ?? null,
    p_vigencia: filters.vigencia ?? null,
    p_with_amount: filters.withAmount ?? null,
    p_seen_after: filters.seenAfter ?? null,
    p_mechanism: mechanismOf(filters),
  };
}

export async function searchLive(client: SupabaseClient, filters: TenderFilters): Promise<TenderSearchResult> {
  const { data, error } = await client.rpc("search_tenders", {
    ...filterArgs(filters),
    p_sort: filters.sort,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });
  if (error) fail("search_tenders", error.message);
  const rows = (data ?? []) as JsonRecord[];
  return {
    items: rows.map(mapTender),
    total: Number(rows[0]?.total_count ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

function facetList(value: unknown, label?: (row: JsonRecord) => string): SearchFacets["regions"] {
  return asArray(value)
    .map((row) => ({
      value: String(row.value ?? ""),
      label: label ? label(row) : String(row.label ?? row.value ?? ""),
      count: asNumber(row.count) ?? 0,
    }))
    .filter((row) => row.value && row.count > 0);
}

/** Facetas y agenda de cierres (mismos filtros que la búsqueda; sin orden ni página). */
export async function facetsLive(client: SupabaseClient, filters: TenderFilters): Promise<SearchFacets> {
  const { data, error } = await client.rpc("search_facets", filterArgs(filters));
  if (error) fail("search_facets", error.message);
  const value = asObject(data) ?? {};
  return {
    total: asNumber(value.total) ?? 0,
    closingDays: asArray(value.closing_days).map((row) => ({ date: String(row.date ?? ""), count: asNumber(row.count) ?? 0 })),
    closingLater: asNumber(value.closing_later) ?? 0,
    regions: facetList(value.regions),
    rubrics: facetList(value.rubrics),
    tenderTypes: facetList(value.tender_types),
    mechanisms: facetList(value.mechanisms, (row) =>
      row.value === "compra_agil" ? MECHANISM_COPY.compra_agil.tab : MECHANISM_COPY.licitacion.tab,
    ),
  };
}

export async function exportLive(client: SupabaseClient, filters: TenderFilters): Promise<{ rows: ExportRow[]; total: number }> {
  const { data, error } = await client.rpc("export_tenders", { ...filterArgs(filters), p_sort: filters.sort });
  if (error) fail("export_tenders", error.message);
  const rows = (data ?? []) as JsonRecord[];
  return {
    total: Number(rows[0]?.total_count ?? 0),
    rows: rows.map((row) => ({
      externalCode: String(row.external_code ?? ""),
      title: String(row.title ?? ""),
      status: String(row.status ?? ""),
      tenderType: asString(row.tender_type),
      organizationName: asString(row.organization_name),
      region: asString(row.region),
      commune: asString(row.commune),
      publishedAt: String(row.published_at ?? ""),
      closingAt: asString(row.closing_at),
      estimatedAmount: asNumber(row.estimated_amount),
      currency: asString(row.currency),
      amountVisibility: asVisibility(row.amount_visibility),
      rubrics: asString(row.rubrics),
      officialUrl: asString(row.official_url),
    })),
  };
}

export async function followedLive(client: SupabaseClient, codes: string[]): Promise<Tender[]> {
  if (!codes.length) return [];
  const { data, error } = await client.rpc("get_tenders_by_codes", { p_codes: codes.slice(0, 100) });
  if (error) fail("get_tenders_by_codes", error.message);
  return ((data ?? []) as JsonRecord[]).map(mapTender);
}

export async function similarLive(client: SupabaseClient, code: string, limit = 4): Promise<SimilarTender[]> {
  const { data, error } = await client.rpc("get_similar_tenders", { p_code: code, p_limit: limit });
  if (error) fail("get_similar_tenders", error.message);
  return ((data ?? []) as JsonRecord[]).map((row) => ({
    externalCode: String(row.external_code ?? ""),
    title: String(row.title ?? "Licitación sin nombre"),
    organizationName: asString(row.organization_name),
    region: asString(row.region),
    closingAt: asString(row.closing_at),
    estimatedAmount: asNumber(row.estimated_amount),
    amountVisibility: asVisibility(row.amount_visibility),
    currency: asString(row.currency),
  }));
}

export async function suggestionsLive(
  client: SupabaseClient,
  kind: SuggestionKind,
  query: { q?: string; region?: string; value?: string; limit?: number },
): Promise<FilterOption[]> {
  const { data, error } = await client.rpc("get_filter_suggestions", {
    p_kind: kind,
    p_q: query.q ?? null,
    p_region: query.region ?? null,
    p_value: query.value ?? null,
    p_limit: query.limit ?? 10,
  });
  if (error) fail("get_filter_suggestions", error.message);
  return asArray(data).map((row) => ({
    value: String(row.value ?? ""),
    label: String(row.label ?? row.value ?? ""),
    count: asNumber(row.count) ?? undefined,
  }));
}

export async function sitemapLive(client: SupabaseClient): Promise<Array<{ code: string; lastModified: string }>> {
  const { data, error } = await client.rpc("get_sitemap_entries");
  if (error) fail("get_sitemap_entries", error.message);
  return ((data ?? []) as JsonRecord[]).map((row) => ({
    code: String(row.external_code ?? ""),
    lastModified: String(row.last_modified ?? ""),
  }));
}

export async function metricsLive(client: SupabaseClient, mechanism: MechanismValue = "licitacion"): Promise<DashboardMetrics> {
  const { data, error } = await client.rpc("get_tender_metrics", { p_mechanism: mechanism });
  if (error) fail("get_tender_metrics", error.message);
  const row = ((data as JsonRecord[] | null)?.[0] ?? {}) as JsonRecord;
  return {
    recent: Number(row.recent ?? 0),
    open: Number(row.open ?? 0),
    closingSoon: Number(row.closing_soon ?? 0),
    closingToday: Number(row.closing_today ?? 0),
    publishedToday: Number(row.published_today ?? 0),
  };
}

export async function optionsLive(client: SupabaseClient): Promise<FilterOptions> {
  const { data, error } = await client.rpc("get_filter_options");
  if (error) fail("get_filter_options", error.message);
  const value = (data ?? {}) as unknown as FilterOptions;
  return {
    rubrics: value.rubrics ?? [],
    categories: value.categories ?? [],
    regions: value.regions ?? [],
    communes: value.communes ?? [],
    organizations: value.organizations ?? [],
    statuses: value.statuses ?? [],
    currencies: value.currencies ?? [],
    tenderTypes: value.tenderTypes ?? [],
  };
}

export async function syncStatusLive(
  client: SupabaseClient,
  source: "licitaciones" | "compra_agil" = "licitaciones",
): Promise<SyncStatus> {
  // Licitaciones va sin argumento (el valor por defecto), compatible con la firma anterior.
  const { data, error } = await client.rpc("get_sync_status", source === "licitaciones" ? {} : { p_source: source });
  if (error) fail("get_sync_status", error.message);
  const row = ((data as JsonRecord[] | null)?.[0] ?? {}) as JsonRecord;
  return {
    lastSuccessfulAt: asString(row.last_successful_at),
    lastFullSuccessAt: asString(row.last_full_success_at),
    lastAttemptAt: asString(row.last_attempt_at),
    lastFinishedAt: asString(row.last_finished_at),
    status: (asString(row.status) ?? "never") as SyncStatus["status"],
  };
}

export async function tenderLive(client: SupabaseClient, code: string): Promise<Tender | null> {
  const { data, error } = await client.rpc("get_tender_detail", { p_code: code });
  if (error) fail("get_tender_detail", error.message);
  if (!data) return null;
  return mapTender(data as JsonRecord);
}
