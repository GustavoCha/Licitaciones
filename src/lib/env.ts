import { z } from "zod";

const optionalUrl = z.string().url().optional().or(z.literal(""));

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  MERCADO_PUBLICO_TICKET: z.string().optional(),
  DEMO_MODE: z.enum(["true", "false"]).optional().default("false"),
  SITE_URL: optionalUrl,
  SYNC_LOOKBACK_DAYS: z.coerce.number().int().min(1).max(30).default(3),
  SYNC_PUBLICATION_WINDOW_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  SYNC_REQUEST_BUDGET: z.coerce.number().int().min(10).max(9999).default(9000),
  SYNC_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(3),
  SYNC_REQUEST_INTERVAL_MS: z.coerce.number().int().min(250).max(10_000).default(350),
  SYNC_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(10_000),
  SYNC_RETRY_ATTEMPTS: z.coerce.number().int().min(0).max(5).default(3),
  SYNC_DETAIL_REFRESH_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  DATA_RETENTION_DAYS: z.coerce.number().int().min(7).max(3650).default(30),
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
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function assertSyncEnv(env = getEnv()): AppEnv & {
  NEXT_PUBLIC_SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  MERCADO_PUBLICO_TICKET: string;
} {
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.MERCADO_PUBLICO_TICKET) {
    throw new Error(
      "Faltan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY o MERCADO_PUBLICO_TICKET.",
    );
  }
  return env as AppEnv & {
    NEXT_PUBLIC_SUPABASE_URL: string;
    SUPABASE_SERVICE_ROLE_KEY: string;
    MERCADO_PUBLICO_TICKET: string;
  };
}
