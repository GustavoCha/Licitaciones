import { z } from "zod";

const optionalUrl = z.string().url().optional().or(z.literal(""));

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SECRET_KEY: z.string().optional(),
  MERCADO_PUBLICO_TICKET: z.string().optional(),
  DEMO_MODE: z.enum(["true", "false"]).optional().default("false"),
  SITE_URL: optionalUrl,
  SYNC_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(30).default(3),
  SYNC_REQUEST_BUDGET: z.coerce.number().int().min(10).max(9999).default(300),
  SYNC_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(1),
  SYNC_REQUEST_INTERVAL_MS: z.coerce.number().int().min(250).max(10_000).default(3000),
  SYNC_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  SYNC_ACTIVE_LISTING_TIMEOUT_MS: z.coerce.number().int().min(5000).max(120_000).default(45_000),
  SYNC_RETRY_ATTEMPTS: z.coerce.number().int().min(0).max(5).default(1),
  // Con el listado de activas, estado y cierre se revisan cada hora; el detalle completo
  // se refresca por antigüedad sólo cada SYNC_DETAIL_REFRESH_HOURS.
  SYNC_DETAIL_REFRESH_HOURS: z.coerce.number().int().min(1).max(168).default(72),
  // Si el listado de activas falla en una ejecución, se vuelve al refresco por antigüedad corto.
  SYNC_FALLBACK_REFRESH_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  SYNC_USE_ACTIVE_LISTING: z.enum(["true", "false"]).optional().default("true"),
  SYNC_MAX_ENRICHMENT_ATTEMPTS: z.coerce.number().int().min(2).max(50).default(8),
  SYNC_LOCK_TTL_SECONDS: z.coerce.number().int().min(60).max(7200).default(2400),
  SYNC_STORE_RAW: z.enum(["true", "false"]).optional().default("false"),
  SYNC_RAW_RETENTION_DAYS: z.coerce.number().int().min(1).max(30).default(14),
  SYNC_STUB_RETENTION_DAYS: z.coerce.number().int().min(2).max(365).default(14),
  SYNC_STALE_AFTER_HOURS: z.coerce.number().min(0.5).max(72).default(2),
  DATA_RETENTION_DAYS: z.coerce.number().int().min(7).max(3650).default(30),
  // Compra Ágil (API v2): presupuesto propio por ejecución, pausa entre solicitudes, retención
  // (más corta por su volumen, ~2.300 al día), solape del cursor incremental y cada cuántas
  // horas se toma una foto completa de las publicadas.
  CA_REQUEST_BUDGET: z.coerce.number().int().min(10).max(9999).default(250),
  // Entre inicios de solicitudes: con ~8 s la v2 no respondió 429 en las pruebas (con 3 s, 13 de 250).
  CA_REQUEST_INTERVAL_MS: z.coerce.number().int().min(250).max(20_000).default(8000),
  // La v2 tarda ~5,6 s en la mediana y a veces más de 10 s.
  CA_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(5000).max(60_000).default(20_000),
  // Duración máxima del run: debe caber, junto con el de licitaciones, en el timeout del workflow.
  CA_MAX_MINUTES: z.coerce.number().int().min(5).max(55).default(25),
  CA_RETENTION_DAYS: z.coerce.number().int().min(8).max(365).default(10),
  CA_OVERLAP_MINUTES: z.coerce.number().int().min(0).max(180).default(15),
  CA_SNAPSHOT_HOURS: z.coerce.number().int().min(1).max(168).default(24),
  // Techo diario de solicitudes de ambas sincronizaciones juntas (día calendario de Chile): la
  // guía v2 fija una cuota diaria por ticket y no aclara si se comparte con la API v1.
  SYNC_DAILY_REQUEST_CAP: z.coerce.number().int().min(100).max(20_000).default(9000),
  // Secreto compartido entre el ETL y /api/revalidate. Opcional: sin él no se revalida.
  REVALIDATE_SECRET: z.string().min(32).optional().or(z.literal("")),
});

export type AppEnv = z.infer<typeof schema>;

export function getEnv(): AppEnv {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Configuración inválida: ${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}

export function hasPublicDatabaseConfig(env = getEnv()): boolean {
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function assertSyncEnv(env = getEnv()): AppEnv & {
  NEXT_PUBLIC_SUPABASE_URL: string;
  SUPABASE_SECRET_KEY: string;
  MERCADO_PUBLICO_TICKET: string;
} {
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.MERCADO_PUBLICO_TICKET) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY o MERCADO_PUBLICO_TICKET.",
    );
  }
  return env as AppEnv & {
    NEXT_PUBLIC_SUPABASE_URL: string;
    SUPABASE_SECRET_KEY: string;
    MERCADO_PUBLICO_TICKET: string;
  };
}
