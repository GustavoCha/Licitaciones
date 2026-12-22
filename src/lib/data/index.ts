import { unstable_cache } from "next/cache";

import { redactSecrets } from "@/lib/chilecompra/errors";
import {
  dashboardDemo,
  demoTenderByCode,
  demoTenders,
  exportDemo,
  followedDemo,
  similarDemo,
  suggestionsDemo,
} from "@/lib/data/demo";
import {
  exportLive,
  facetsLive,
  followedLive,
  metricsLive,
  optionsLive,
  searchLive,
  similarLive,
  sitemapLive,
  suggestionsLive,
  syncStatusLive,
  tenderLive,
} from "@/lib/data/live";
import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";
import { looseMechanismCounts, mechanismOf } from "@/lib/mechanism";
import { anyWordQuery } from "@/lib/search-query";
import { createPublicClient } from "@/lib/supabase";
import type {
  DashboardData,
  DashboardMetrics,
  DataMode,
  ExportRow,
  FilterOption,
  FilterOptions,
  MechanismValue,
  SearchFacets,
  SimilarTender,
  SuggestionKind,
  SyncStatus,
  Tender,
  TenderFilters,
  TenderSearchResult,
} from "@/lib/types";

export const TENDERS_CACHE_TAG = "tenders";

const emptyOptions: FilterOptions = {
  rubrics: [],
  categories: [],
  regions: [],
  communes: [],
  organizations: [],
  statuses: [],
  currencies: [],
  tenderTypes: [],
};

const emptyMetrics: DashboardMetrics = { recent: 0, open: 0, closingSoon: 0, closingToday: 0, publishedToday: 0 };

export const SAFE_DATA_ERROR =
  "No pudimos consultar los datos en este momento. Los datos válidos no se pierden por este error; intenta nuevamente en unos minutos.";

function client() {
  const value = createPublicClient();
  if (!value) throw new Error("Supabase no está configurado.");
  return value;
}

/**
 * S-2: el detalle técnico (PostgREST/Postgres) se registra sólo en el servidor con un
 * identificador de incidente; el usuario recibe un mensaje seguro y ese identificador.
 */
export function reportDataError(context: string, error: unknown): string {
  const incidentId = globalThis.crypto.randomUUID().slice(0, 8);
  const detail = error instanceof Error ? error.message : String(error);
  console.error(
    JSON.stringify({
      level: "error",
      event: "data_access_failed",
      incidentId,
      context,
      detail: redactSecrets(detail).slice(0, 500),
      at: new Date().toISOString(),
    }),
  );
  return incidentId;
}

// S-6 / §5.6: cachés separadas. Métricas, opciones y estado son globales; la búsqueda usa como
// clave los filtros ya normalizados por parseTenderFilters (parámetros desconocidos descartados).
const cachedSearch = unstable_cache(async (filters: TenderFilters) => searchLive(client(), filters), ["lf-search-v4"], {
  revalidate: 300,
  tags: [TENDERS_CACHE_TAG],
});
// Las facetas no dependen del orden ni de la página: la clave los fija para compartir caché.
const cachedFacets = unstable_cache(async (filters: TenderFilters) => facetsLive(client(), filters), ["lf-facets-v3"], {
  revalidate: 300,
  tags: [TENDERS_CACHE_TAG],
});
const cachedMetrics = unstable_cache(async (mechanism: MechanismValue) => metricsLive(client(), mechanism), ["lf-metrics-v3"], {
  revalidate: 300,
  tags: [TENDERS_CACHE_TAG],
});
const cachedOptions = unstable_cache(async () => optionsLive(client()), ["lf-options-v2"], {
  revalidate: 900,
  tags: [TENDERS_CACHE_TAG],
});
type SyncSource = "licitaciones" | "compra_agil";
const cachedSync = unstable_cache(async (source: SyncSource = "licitaciones") => syncStatusLive(client(), source), ["lf-sync-v3"], {
  revalidate: 60,
  tags: [TENDERS_CACHE_TAG],
});
const cachedTender = unstable_cache(async (code: string): Promise<Tender | null> => tenderLive(client(), code), ["lf-tender-v2"], {
  revalidate: 300,
  tags: [TENDERS_CACHE_TAG],
});

const cachedSimilar = unstable_cache(async (code: string) => similarLive(client(), code), ["lf-similar-v1"], {
  revalidate: 900,
  tags: [TENDERS_CACHE_TAG],
});
// La clave incluye los códigos ordenados: listas iguales comparten caché sin importar el orden.
const cachedFollowed = unstable_cache(async (codes: string[]) => followedLive(client(), codes), ["lf-followed-v1"], {
  revalidate: 300,
  tags: [TENDERS_CACHE_TAG],
});
const cachedSuggestions = unstable_cache(
  async (kind: SuggestionKind, q: string | null, region: string | null) =>
    suggestionsLive(client(), kind, { q: q ?? undefined, region: region ?? undefined, limit: 12 }),
  ["lf-suggestions-v1"],
  { revalidate: 900, tags: [TENDERS_CACHE_TAG] },
);
const cachedSitemap = unstable_cache(async () => sitemapLive(client()), ["lf-sitemap-v1"], {
  revalidate: 3600,
  tags: [TENDERS_CACHE_TAG],
});

type Guarded<T> = { data: T; mode: DataMode; incidentId?: string };

/** Ejecuta una lectura según el modo (demo, sin configurar, vivo) y nunca filtra errores técnicos. */
async function guarded<T>(context: string, empty: T, demo: () => T, live: () => Promise<T>): Promise<Guarded<T>> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return { data: demo(), mode: "demo" };
  if (!hasPublicDatabaseConfig(env)) return { data: empty, mode: "unconfigured" };
  try {
    return { data: await live(), mode: "live" };
  } catch (error) {
    return { data: empty, mode: "error", incidentId: reportDataError(context, error) };
  }
}

export function getSimilarTenders(code: string): Promise<Guarded<SimilarTender[]>> {
  return guarded("similar_tenders", [], () => similarDemo(code), () => cachedSimilar(code));
}

export function getFollowedTenders(codes: string[]): Promise<Guarded<Tender[]>> {
  const unique = [...new Set(codes)].slice(0, 100).sort();
  return guarded("followed_tenders", [], () => followedDemo(unique), () => cachedFollowed(unique));
}

export function getFilterSuggestions(
  kind: SuggestionKind,
  query: { q?: string; region?: string },
): Promise<Guarded<FilterOption[]>> {
  return guarded(
    "filter_suggestions",
    [],
    () => suggestionsDemo(kind, { ...query, limit: 12 }),
    () => cachedSuggestions(kind, query.q ?? null, query.region ?? null),
  );
}

/**
 * Exportación (G-6): sin caché de datos, máximo 1.000 filas en SQL y en demo. Exporta lo mismo que
 * muestra la portada: si ninguna coincide con todas las palabras, las que tienen alguna.
 */
export function getExportRows(filters: TenderFilters): Promise<Guarded<{ rows: ExportRow[]; total: number }>> {
  const loosen = anyWordQuery(filters.q) !== null;
  const loose: TenderFilters = { ...filters, match: "any" };
  return guarded(
    "export_tenders",
    { rows: [], total: 0 },
    () => {
      const strict = exportDemo(filters);
      return strict.total === 0 && loosen ? exportDemo(loose) : strict;
    },
    async () => {
      const strict = await exportLive(client(), filters);
      return strict.total === 0 && loosen ? exportLive(client(), loose) : strict;
    },
  );
}

export function getSitemapEntries(): Promise<Guarded<Array<{ code: string; lastModified: string }>>> {
  return guarded(
    "sitemap",
    [],
    () => demoTenders().map((item) => ({ code: item.externalCode, lastModified: item.publishedAt })),
    () => cachedSitemap(),
  );
}

/**
 * Búsqueda más amplia: si ninguna coincide con todas las palabras, se repite con alguna de ellas
 * (búsqueda, facetas y agenda juntas, para que todo hable de la misma lista). Con facetas caídas y
 * fuera de la primera página no se sabe si hubo coincidencias exactas, así que no se amplía.
 */
async function looseView(
  filters: TenderFilters,
  search: TenderSearchResult,
  facets: SearchFacets | null,
): Promise<{ search: TenderSearchResult; facets: SearchFacets | null } | null> {
  if (filters.match === "any" || anyWordQuery(filters.q) === null) return null;
  const strictTotal = facets?.total ?? (filters.page === 1 ? search.total : null);
  if (strictTotal !== 0) return null;
  const loose: TenderFilters = { ...filters, match: "any" };
  const [looseSearch, looseFacets] = await Promise.all([cachedSearch(loose), facetsOrNull(loose)]);
  if ((looseFacets?.total ?? looseSearch.total) === 0) return null;
  return {
    search: looseSearch,
    facets:
      looseFacets && facets
        ? { ...looseFacets, mechanisms: looseMechanismCounts(facets.mechanisms, looseFacets.mechanisms) }
        : looseFacets,
  };
}

/** El estado de Compra Ágil es un complemento: si falla, la portada usa el de licitaciones. */
async function compraAgilSyncOrUndefined(): Promise<SyncStatus | undefined> {
  try {
    return await cachedSync("compra_agil");
  } catch (error) {
    reportDataError("sync_status_compra_agil", error);
    return undefined;
  }
}

function unconfigured(filters: TenderFilters): DashboardData {
  return {
    search: { items: [], total: 0, page: filters.page, pageSize: filters.pageSize },
    metrics: emptyMetrics,
    options: emptyOptions,
    sync: { lastSuccessfulAt: null, lastAttemptAt: null, status: "never" },
    facets: null,
    mode: "unconfigured",
  };
}

function facetKey(filters: TenderFilters): TenderFilters {
  return { ...filters, sort: "recent", page: 1, pageSize: 25 };
}

/** Las facetas son un complemento: si fallan se registra el incidente y la búsqueda sigue. */
async function facetsOrNull(filters: TenderFilters): Promise<SearchFacets | null> {
  try {
    return await cachedFacets(facetKey(filters));
  } catch (error) {
    reportDataError("search_facets", error);
    return null;
  }
}

/**
 * `allowLoose: false` mantiene la búsqueda exacta (el feed de una búsqueda guardada no debe cambiar
 * de criterio por su cuenta).
 */
export async function getDashboardData(
  filters: TenderFilters,
  { allowLoose = true }: { allowLoose?: boolean } = {},
): Promise<DashboardData> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return dashboardDemo(filters, new Date(), { allowLoose });
  if (!hasPublicDatabaseConfig(env)) return unconfigured(filters);
  try {
    const [search, metrics, options, sync, syncCompraAgil, facets] = await Promise.all([
      cachedSearch(filters),
      cachedMetrics(mechanismOf(filters)),
      cachedOptions(),
      cachedSync("licitaciones"),
      compraAgilSyncOrUndefined(),
      facetsOrNull(filters),
    ]);
    const loose = allowLoose ? await looseView(filters, search, facets) : null;
    return {
      search: loose?.search ?? search,
      metrics,
      options,
      sync,
      syncCompraAgil,
      facets: loose ? loose.facets : facets,
      looseMatch: Boolean(loose),
      mode: "live",
    };
  } catch (error) {
    const incidentId = reportDataError("dashboard", error);
    return {
      ...unconfigured(filters),
      sync: { lastSuccessfulAt: null, lastAttemptAt: null, status: "failed" },
      mode: "error",
      errorMessage: SAFE_DATA_ERROR,
      incidentId,
    };
  }
}

export async function getSyncStatus(): Promise<{ sync: SyncStatus; mode: DataMode }> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return { sync: dashboardDemo(emptyFiltersForDemo()).sync, mode: "demo" };
  if (!hasPublicDatabaseConfig(env)) return { sync: { lastSuccessfulAt: null, lastAttemptAt: null, status: "never" }, mode: "unconfigured" };
  try {
    return { sync: await cachedSync("licitaciones"), mode: "live" };
  } catch (error) {
    reportDataError("sync_status", error);
    return { sync: { lastSuccessfulAt: null, lastAttemptAt: null, status: "failed" }, mode: "error" };
  }
}

function emptyFiltersForDemo(): TenderFilters {
  return { publishedFrom: "1970-01-01", publishedTo: "2999-12-31", sort: "recent", page: 1, pageSize: 1 };
}

export async function getTenderByCode(
  code: string,
): Promise<{ tender: Tender | null; mode: DataMode; incidentId?: string }> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return { tender: demoTenderByCode(code), mode: "demo" };
  if (!hasPublicDatabaseConfig(env)) return { tender: null, mode: "unconfigured" };
  try {
    return { tender: await cachedTender(code), mode: "live" };
  } catch (error) {
    return { tender: null, mode: "error", incidentId: reportDataError("tender_detail", error) };
  }
}
