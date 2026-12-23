/** Utilidades compartidas por las sincronizaciones de licitaciones (v1) y Compra Ágil (v2). */
import { randomUUID } from "node:crypto";

import type { SupabaseClient } from "@supabase/supabase-js";

import { redactSecrets } from "../src/lib/chilecompra/errors";
import { parseChileCompraDate } from "../src/lib/chilecompra/normalizer";
import { santiagoDateKey } from "../src/lib/time";

export function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

/** Mensaje apto para logs y `sync_runs`: sin ticket, clave de servicio ni UUID. */
export function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Error desconocido";
  return redactSecrets(message, [process.env.MERCADO_PUBLICO_TICKET, process.env.SUPABASE_SECRET_KEY]).slice(0, 1000);
}

export function lockHolder(): string {
  const runner = process.env.GITHUB_RUN_ID ? `gha-${process.env.GITHUB_RUN_ID}` : "local";
  return `${runner}-${randomUUID().slice(0, 8)}`;
}

/**
 * D-2: ambas sincronizaciones usan el mismo ticket, así que comparten el candado en base de datos
 * (`acquire_sync_lock`): nunca corren a la vez, aunque se lancen en paralelo o desde un equipo local.
 */
export async function acquireLock(client: SupabaseClient, holder: string, ttlSeconds: number): Promise<boolean> {
  const { data, error } = await client.rpc("acquire_sync_lock", { p_holder: holder, p_ttl_seconds: ttlSeconds });
  if (error) {
    throw new Error(
      `No se pudo tomar el candado de sincronización (${error.message}). ` +
        "Aplica la migración 202612210001_phase0_security_and_data_quality.sql.",
    );
  }
  return data === true;
}

export async function releaseLock(client: SupabaseClient, holder: string, label = "sync"): Promise<void> {
  const { error } = await client.rpc("release_sync_lock", { p_holder: holder });
  if (error) console.error(`[${label}] No se pudo liberar el candado: ${safeError(error)}`);
}

/** Solicitudes usadas hoy (día calendario de Chile) por otras ejecuciones de cualquier fuente. */
export async function requestsTodayExcluding(client: SupabaseClient, runId: string | null): Promise<number | null> {
  const since = parseChileCompraDate(`${santiagoDateKey()}T00:00:00`);
  if (!since) return null;
  let query = client.from("sync_runs").select("api_requests").gte("started_at", since);
  if (runId) query = query.neq("id", runId);
  const { data, error } = await query;
  if (error) return null;
  return (data ?? []).reduce((sum, row) => sum + Number((row as { api_requests: number }).api_requests ?? 0), 0);
}

/** Pide a la app invalidar su caché tras una carga útil (si hay secreto y URL pública). */
export async function requestRevalidation(secret: string | undefined): Promise<string> {
  const site = process.env.SITE_URL;
  if (!secret || !site || !site.startsWith("https://")) return "skipped";
  try {
    const response = await fetch(new URL("/api/revalidate", site), {
      method: "POST",
      headers: { "x-revalidate-secret": secret },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? "ok" : `http_${response.status}`;
  } catch {
    return "error";
  }
}

/**
 * Recordatorios de cierre para lo que la gente sigue y purga de avisos antiguos. Los avisos de
 * cambios ya se crearon solos (disparador sobre tender_events); un error aquí no detiene la carga.
 */
export async function refreshNotifications(
  client: SupabaseClient,
  failures: Array<{ code: string; error: string }>,
): Promise<{ reminders: number; purged: number } | null> {
  const { data, error } = await client.rpc("refresh_notifications", { p_keep_days: 120 });
  if (error) {
    failures.push({ code: "notifications", error: safeError(error) });
    return null;
  }
  const result = (data ?? {}) as { reminders?: number; purged?: number };
  return { reminders: result.reminders ?? 0, purged: result.purged ?? 0 };
}
