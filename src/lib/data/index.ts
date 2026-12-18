import { unstable_cache } from "next/cache";

import { dashboardDemo, demoTenderByCode } from "@/lib/data/demo";
import {
  metricsLive,
  optionsLive,
  searchLive,
  syncStatusLive,
  tenderLive,
} from "@/lib/data/live";
import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase";
import type {
  DashboardData,
  DataMode,
  FilterOptions,
  Tender,
  TenderFilters,
} from "@/lib/types";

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

const cachedLiveDashboard = unstable_cache(
  async (filters: TenderFilters): Promise<DashboardData> => {
    const client = createPublicClient();
    if (!client) throw new Error("Supabase no está configurado.");
    const [search, metrics, options, sync] = await Promise.all([
      searchLive(client, filters),
      metricsLive(client),
      optionsLive(client),
      syncStatusLive(client),
    ]);
    return { search, metrics, options, sync, mode: "live" };
  },
  ["licitafoco-dashboard-v1"],
  { revalidate: 300, tags: ["tenders"] },
);

const cachedTender = unstable_cache(
  async (code: string): Promise<Tender | null> => {
    const client = createPublicClient();
    return client ? tenderLive(client, code) : null;
  },
  ["licitafoco-tender-v1"],
  { revalidate: 300, tags: ["tenders"] },
);

export async function getDashboardData(filters: TenderFilters): Promise<DashboardData> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return dashboardDemo(filters);
  if (!hasPublicDatabaseConfig(env)) {
    return {
      search: { items: [], total: 0, page: filters.page, pageSize: filters.pageSize },
      metrics: { recent: 0, open: 0, closingSoon: 0 },
      options: emptyOptions,
      sync: { lastSuccessfulAt: null, lastAttemptAt: null, status: "never" },
      mode: "unconfigured",
    };
  }
  try {
    return await cachedLiveDashboard(filters);
  } catch (error) {
    return {
      search: { items: [], total: 0, page: filters.page, pageSize: filters.pageSize },
      metrics: { recent: 0, open: 0, closingSoon: 0 },
      options: emptyOptions,
      sync: { lastSuccessfulAt: null, lastAttemptAt: new Date().toISOString(), status: "failed" },
      mode: "error",
      errorMessage: error instanceof Error ? error.message : "Error inesperado al consultar los datos.",
    };
  }
}

export async function getTenderByCode(code: string): Promise<{ tender: Tender | null; mode: DataMode }> {
  const env = getEnv();
  if (env.DEMO_MODE === "true") return { tender: demoTenderByCode(code), mode: "demo" };
  if (!hasPublicDatabaseConfig(env)) return { tender: null, mode: "unconfigured" };
  try {
    return { tender: await cachedTender(code), mode: "live" };
  } catch {
    return { tender: null, mode: "error" };
  }
}
