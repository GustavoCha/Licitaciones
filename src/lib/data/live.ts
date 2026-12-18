import type { SupabaseClient } from "@supabase/supabase-js";

import type {
  DashboardMetrics,
  FilterOptions,
  SyncStatus,
  Tender,
  TenderFilters,
  TenderItem,
  TenderSearchResult,
} from "@/lib/types";

type JsonRecord = Record<string, unknown>;

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asArray(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object") : [];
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
    currency: asString(row.currency),
    officialUrl: asString(row.official_url),
    enrichmentStatus: (asString(row.enrichment_status) ?? "pending") as Tender["enrichmentStatus"],
    rubrics,
    categories,
    items: asArray(row.items).map(mapItem),
    lastSyncedAt: String(row.last_synced_at ?? row.updated_at ?? ""),
  };
}

function fail(context: string, message: string): never {
  throw new Error(`${context}: ${message}`);
}

export async function searchLive(client: SupabaseClient, filters: TenderFilters): Promise<TenderSearchResult> {
  const { data, error } = await client.rpc("search_tenders", {
    p_q: filters.q ?? null,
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
    p_sort: filters.sort,
    p_page: filters.page,
    p_page_size: filters.pageSize,
  });
  if (error) fail("No se pudo consultar licitaciones", error.message);
  const rows = (data ?? []) as JsonRecord[];
  return {
    items: rows.map(mapTender),
    total: Number(rows[0]?.total_count ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export async function metricsLive(client: SupabaseClient): Promise<DashboardMetrics> {
  const { data, error } = await client.rpc("get_tender_metrics");
  if (error) fail("No se pudieron calcular los indicadores", error.message);
  const row = ((data as JsonRecord[] | null)?.[0] ?? {}) as JsonRecord;
  return {
    recent: Number(row.recent ?? 0),
    open: Number(row.open ?? 0),
    closingSoon: Number(row.closing_soon ?? 0),
  };
}

export async function optionsLive(client: SupabaseClient): Promise<FilterOptions> {
  const { data, error } = await client.rpc("get_filter_options");
  if (error) fail("No se pudieron cargar los filtros", error.message);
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

export async function syncStatusLive(client: SupabaseClient): Promise<SyncStatus> {
  const { data, error } = await client.rpc("get_sync_status");
  if (error) fail("No se pudo leer el estado de sincronización", error.message);
  const row = ((data as JsonRecord[] | null)?.[0] ?? {}) as JsonRecord;
  return {
    lastSuccessfulAt: asString(row.last_successful_at),
    lastAttemptAt: asString(row.last_attempt_at),
    status: (asString(row.status) ?? "never") as SyncStatus["status"],
  };
}

export async function tenderLive(client: SupabaseClient, code: string): Promise<Tender | null> {
  const { data, error } = await client.rpc("get_tender_detail", { p_code: code });
  if (error) fail("No se pudo consultar el detalle", error.message);
  if (!data) return null;
  return mapTender(data as JsonRecord);
}
