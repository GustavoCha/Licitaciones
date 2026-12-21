import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  BudgetExceededError,
  ChileCompraClient,
  isChileCompraRateLimitError,
  RequestBudget,
  shouldStopRun,
  TicketInvalidError,
} from "../src/lib/chilecompra/client";
import { errorKind, redactSecrets } from "../src/lib/chilecompra/errors";
import {
  normalizeDetail,
  normalizeListItem,
  parseChileCompraDate,
  sanitizeRawDetail,
} from "../src/lib/chilecompra/normalizer";
import { assertSyncEnv } from "../src/lib/env";
import { createServiceClient } from "../src/lib/supabase";
import {
  addCoverage,
  compareCandidates,
  coveragePercent,
  emptyCoverage,
  enrichmentFailureState,
  isSystemicError,
  needsEnrichment,
  nextRefreshForPartial,
  type EnrichmentState,
} from "../src/lib/sync/policy";
import { publicDateWindow, santiagoDateKey, shiftDateKey } from "../src/lib/time";

if (existsSync(".env.local")) loadEnvFile(".env.local");

type CliOptions = { days?: number; resumeRunId?: string };
type ExistingTender = EnrichmentState;

const STATE_COLUMNS =
  "external_code,enrichment_status,enrichment_attempts,created_at,last_enriched_at,next_enrichment_at,published_at";

function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {};
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index]!;
    if (value === "--days") options.days = Number(args[index + 1]);
    if (value.startsWith("--days=")) options.days = Number(value.split("=")[1]);
    if (value === "--resume") options.resumeRunId = args[index + 1];
    if (value.startsWith("--resume=")) options.resumeRunId = value.split("=")[1];
  }
  if (options.days !== undefined && (!Number.isInteger(options.days) || options.days < 1 || options.days > 30)) {
    throw new Error("--days debe ser un entero entre 1 y 30.");
  }
  return options;
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}

function safeError(error: unknown): string {
  const message = error instanceof Error ? error.message : "Error desconocido";
  return redactSecrets(message, [process.env.MERCADO_PUBLICO_TICKET, process.env.SUPABASE_SECRET_KEY]).slice(0, 1000);
}

async function selectExisting(client: SupabaseClient, codes: string[]): Promise<ExistingTender[]> {
  const result: ExistingTender[] = [];
  for (const batch of chunks(codes, 300)) {
    const { data, error } = await client.from("tenders").select(STATE_COLUMNS).in("external_code", batch);
    if (error) throw new Error(`No se pudo leer el estado previo: ${error.message}`);
    result.push(...((data ?? []) as ExistingTender[]));
  }
  return result;
}

async function selectEnrichmentBacklog(client: SupabaseClient): Promise<ExistingTender[]> {
  const result: ExistingTender[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("tenders")
      .select(STATE_COLUMNS)
      .in("enrichment_status", ["pending", "partial", "failed"])
      .order("created_at", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`No se pudo leer la cola de enriquecimiento: ${error.message}`);
    const page = (data ?? []) as ExistingTender[];
    result.push(...page);
    if (page.length < pageSize) return result;
  }
}

async function updateRun(client: SupabaseClient, runId: string, values: Record<string, unknown>) {
  const { error } = await client.from("sync_runs").update(values).eq("id", runId);
  if (error) throw new Error(`No se pudo actualizar sync_runs: ${error.message}`);
}

async function recordEnrichmentFailure(
  client: SupabaseClient,
  current: ExistingTender | undefined,
  code: string,
  message: string,
  maxAttempts: number,
): Promise<ExistingTender> {
  const attemptedAt = new Date();
  const next = enrichmentFailureState(current, maxAttempts, attemptedAt);
  const values = {
    ...next,
    last_enrichment_attempt_at: attemptedAt.toISOString(),
    last_enrichment_error: message,
  };
  const { error } = await client.from("tenders").update(values).eq("external_code", code);
  if (error) throw new Error(`No se pudo guardar el cooldown de ${code}: ${error.message}`);
  return {
    external_code: code,
    enrichment_status: next.enrichment_status,
    enrichment_attempts: next.enrichment_attempts,
    created_at: current?.created_at ?? attemptedAt.toISOString(),
    last_enriched_at: current?.last_enriched_at ?? null,
    next_enrichment_at: next.next_enrichment_at,
    published_at: current?.published_at ?? null,
  };
}

function lockHolder(): string {
  const runner = process.env.GITHUB_RUN_ID ? `gha-${process.env.GITHUB_RUN_ID}` : "local";
  return `${runner}-${randomUUID().slice(0, 8)}`;
}

async function acquireLock(client: SupabaseClient, holder: string, ttlSeconds: number): Promise<boolean> {
  const { data, error } = await client.rpc("acquire_sync_lock", { p_holder: holder, p_ttl_seconds: ttlSeconds });
  if (error) {
    throw new Error(
      `No se pudo tomar el candado de sincronización (${error.message}). ` +
        "Aplica la migración 202612210001_phase0_security_and_data_quality.sql.",
    );
  }
  return data === true;
}

async function releaseLock(client: SupabaseClient, holder: string): Promise<void> {
  const { error } = await client.rpc("release_sync_lock", { p_holder: holder });
  if (error) console.error(`[sync] No se pudo liberar el candado: ${safeError(error)}`);
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const env = assertSyncEnv();
  const client = createServiceClient();

  // D-2: GitHub Actions ya serializa sus propias ejecuciones (grupo `concurrency`), pero un
  // `npm run sync` local con el mismo ticket provocaría el error 10500. El candado lo impide.
  const holder = lockHolder();
  if (!(await acquireLock(client, holder, env.SYNC_LOCK_TTL_SECONDS))) {
    console.log("[sync] Otra sincronización está en curso con este proyecto; se omite esta ejecución.");
    return;
  }

  try {
    await run(cli, env, client);
  } finally {
    await releaseLock(client, holder);
  }
}

type SnapshotResult = { received: number; matched: number; changed: number; inserted: number; events: number };

function addSnapshot(total: SnapshotResult, part: Partial<SnapshotResult> | null | undefined): SnapshotResult {
  for (const key of Object.keys(total) as Array<keyof SnapshotResult>) total[key] += Number(part?.[key] ?? 0);
  return total;
}

const emptySnapshot = (): SnapshotResult => ({ received: 0, matched: 0, changed: 0, inserted: 0, events: 0 });

/** Aplica filas de un listado en lotes (estado, cierre y título de licitaciones conocidas). */
async function applySnapshot(
  client: SupabaseClient,
  rows: ReturnType<typeof normalizeListItem>[],
  source: "activas" | "listing",
  insertUnknown: boolean,
): Promise<SnapshotResult> {
  const total = emptySnapshot();
  for (const batch of chunks(rows, 2000)) {
    const payload = batch.map((row) => ({
      external_code: row.external_code,
      title: row.title,
      status: row.status,
      status_code: row.status_code,
      closing_at: row.closing_at,
      official_url: row.official_url,
    }));
    const { data, error } = await client.rpc("apply_listing_snapshot", {
      p_rows: payload,
      p_source: source,
      p_insert_unknown: insertUnknown,
    });
    if (error) throw new Error(`No se pudo aplicar el listado ${source}: ${error.message}`);
    addSnapshot(total, data as Partial<SnapshotResult>);
  }
  return total;
}

function normalizeRows(rows: unknown[], label: string, failures: Array<{ code: string; error: string }>) {
  const result: ReturnType<typeof normalizeListItem>[] = [];
  let invalid = 0;
  for (const row of rows) {
    try {
      result.push(normalizeListItem(row));
    } catch (error) {
      invalid += 1;
      if (invalid <= 5) failures.push({ code: label, error: safeError(error) });
    }
  }
  return { rows: result, invalid };
}

/** Solicitudes usadas hoy (día calendario de Chile) por otras ejecuciones; se suma la actual aparte. */
async function requestsTodayExcluding(client: SupabaseClient, runId: string): Promise<number | null> {
  const since = parseChileCompraDate(`${santiagoDateKey()}T00:00:00`);
  if (!since) return null;
  const { data, error } = await client
    .from("sync_runs")
    .select("api_requests")
    .gte("started_at", since)
    .neq("id", runId);
  if (error) return null;
  return (data ?? []).reduce((sum, row) => sum + Number((row as { api_requests: number }).api_requests ?? 0), 0);
}

/** Pide a la app invalidar su caché tras una carga útil (si hay secreto y URL pública). */
async function requestRevalidation(env: ReturnType<typeof assertSyncEnv>): Promise<string> {
  const site = process.env.SITE_URL;
  if (!env.REVALIDATE_SECRET || !site || !site.startsWith("https://")) return "skipped";
  try {
    const response = await fetch(new URL("/api/revalidate", site), {
      method: "POST",
      headers: { "x-revalidate-secret": env.REVALIDATE_SECRET },
      signal: AbortSignal.timeout(10_000),
    });
    return response.ok ? "ok" : `http_${response.status}`;
  } catch {
    return "error";
  }
}

async function run(cli: CliOptions, env: ReturnType<typeof assertSyncEnv>, client: SupabaseClient) {
  const budget = new RequestBudget(env.SYNC_REQUEST_BUDGET);
  const api = new ChileCompraClient({
    ticket: env.MERCADO_PUBLICO_TICKET,
    budget,
    requestIntervalMs: env.SYNC_REQUEST_INTERVAL_MS,
    timeoutMs: env.SYNC_REQUEST_TIMEOUT_MS,
    retryAttempts: env.SYNC_RETRY_ATTEMPTS,
  });

  const { data: orphanCount, error: orphanError } = await client.rpc("close_orphan_sync_runs", {
    p_older_than_minutes: Math.ceil(env.SYNC_LOCK_TTL_SECONDS / 60) + 5,
  });
  if (orphanError) console.error(`[sync] No se pudieron cerrar ejecuciones huérfanas: ${safeError(orphanError)}`);
  else if (Number(orphanCount) > 0) console.log(`[sync] Ejecuciones huérfanas cerradas: ${orphanCount}`);

  const days = cli.days ?? env.SYNC_LOOKBACK_DAYS;
  const mode = cli.resumeRunId ? "resume" : days >= 7 ? "initial" : "incremental";
  const { data: created, error: createError } = await client
    .from("sync_runs")
    .insert({ mode, api_budget: budget.maximum, metadata: { days } })
    .select("id")
    .single();
  if (createError || !created) throw new Error(`No se pudo iniciar sync_runs: ${createError?.message}`);
  const runId = String(created.id);

  let received = 0;
  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let failed = 0;
  let abandoned = 0;
  let listFailureCount = 0;
  let rateLimited = false;
  let fatalError: unknown = null;
  const failures: Array<{ code: string; error: string }> = [];
  const errorsByKind: Record<string, number> = {};
  const eventsByKind: Record<string, number> = {};
  const coverage = emptyCoverage();
  const countError = (error: unknown) => {
    const kind = errorKind(error);
    errorsByKind[kind] = (errorsByKind[kind] ?? 0) + 1;
  };
  let activeListing: Record<string, unknown> = { used: false };
  let listingSnapshot = emptySnapshot();

  try {
    let resumeCodes: string[] | null = null;
    if (cli.resumeRunId) {
      const { data, error } = await client
        .from("sync_runs")
        .select("checkpoint")
        .eq("id", cli.resumeRunId)
        .single();
      if (error) throw new Error(`No se pudo leer el checkpoint: ${error.message}`);
      const checkpoint = (data?.checkpoint ?? {}) as { remainingCodes?: unknown };
      resumeCodes = Array.isArray(checkpoint.remainingCodes)
        ? checkpoint.remainingCodes.filter((code): code is string => typeof code === "string")
        : [];
    }

    // B-2: un solo listado `estado=activas` actualiza estado, cierre y título de las licitaciones
    // conocidas y marca para detalle sólo las que cambiaron o desaparecieron. No agrega códigos
    // nuevos (eso lo hacen los listados por fecha), así que no amplía la ventana ni la retención.
    let activeOk = false;
    if (!resumeCodes && env.SYNC_USE_ACTIVE_LISTING === "true") {
      try {
        const rawActive = await api.listActive(env.SYNC_ACTIVE_LISTING_TIMEOUT_MS);
        const { rows, invalid } = normalizeRows(rawActive, "activas", failures);
        const snapshot = await applySnapshot(client, rows, "activas", false);
        const { data: vanished, error: vanishedError } = await client.rpc("mark_vanished_tenders", {
          p_active_codes: rows.map((row) => row.external_code),
          p_recheck_hours: 6,
        });
        if (vanishedError) throw new Error(`No se pudo revisar desapariciones: ${vanishedError.message}`);
        activeListing = { used: true, invalid, ...snapshot, vanished };
        activeOk = true;
      } catch (error) {
        if (error instanceof TicketInvalidError) throw error;
        countError(error);
        const message = safeError(error);
        failures.push({ code: "activas", error: message });
        activeListing = { used: true, ok: false, error: errorKind(error) };
        console.error(`[sync] listado activas: ${message}`);
        if (shouldStopRun(error)) rateLimited = true;
      }
      await updateRun(client, runId, {
        api_requests: budget.used,
        checkpoint: { phase: "active", ok: activeOk },
      });
    }

    const today = santiagoDateKey();
    const dates = Array.from({ length: days }, (_, index) => shiftDateKey(today, -index));
    const listItems = new Map<string, ReturnType<typeof normalizeListItem>>();

    // B-3: los listados por fecha se mantienen como descubrimiento y recuperación.
    if (!resumeCodes && !rateLimited) {
      for (const date of dates) {
        try {
          const { rows } = normalizeRows(await api.listByDate(date), `fecha:${date}`, failures);
          for (const row of rows) listItems.set(row.external_code, row);
          await updateRun(client, runId, {
            api_requests: budget.used,
            checkpoint: { phase: "extract", lastDate: date, datesProcessed: dates.indexOf(date) + 1 },
          });
        } catch (error) {
          // D-1: un ticket inválido detiene la ejecución completa y la deja como `failed`.
          if (error instanceof TicketInvalidError) throw error;
          countError(error);
          const message = safeError(error);
          failed += 1;
          listFailureCount += 1;
          failures.push({ code: `listado:${date}`, error: message });
          console.error(`[sync] listado ${date}: ${message}`);
          rateLimited ||= isChileCompraRateLimitError(error);
          await updateRun(client, runId, {
            api_requests: budget.used,
            records_failed: failed,
            checkpoint: { phase: "extract", failedDate: date, error: message },
          });
          if (shouldStopRun(error)) {
            rateLimited = true;
            break;
          }
        }
      }
      listingSnapshot = await applySnapshot(client, [...listItems.values()], "listing", true);
    }

    received = listItems.size || resumeCodes?.length || 0;
    const existing = await selectExisting(client, resumeCodes ?? [...listItems.keys()]);
    const existingMap = new Map(existing.map((item) => [item.external_code, item]));
    const backlog = cli.resumeRunId ? [] : await selectEnrichmentBacklog(client);
    for (const item of backlog) existingMap.set(item.external_code, item);

    // Con `activas` disponible, el refresco por antigüedad se espacia (72 h por defecto): los
    // cambios de estado y cierre ya llegan por el listado. Sin él se vuelve al refresco de 12 h.
    const refreshHours = activeOk ? env.SYNC_DETAIL_REFRESH_HOURS : env.SYNC_FALLBACK_REFRESH_HOURS;
    const refreshBefore = Date.now() - refreshHours * 3_600_000;
    const listingCandidates = [...listItems.keys()].filter((code) =>
      needsEnrichment(existingMap.get(code), refreshBefore),
    );
    const backlogCandidates = backlog
      .filter((item) => needsEnrichment(item, refreshBefore))
      .map((item) => item.external_code);

    const publicWindow = publicDateWindow();
    const { data: staleRows, error: staleError } = await client
      .from("tenders")
      .select(STATE_COLUMNS)
      .gte("published_at", parseChileCompraDate(`${publicWindow.from}T00:00:00`)!)
      .limit(5000);
    if (staleError) throw new Error(`No se pudieron leer licitaciones recientes: ${staleError.message}`);
    const recentExisting = (staleRows ?? []) as ExistingTender[];
    for (const item of recentExisting) existingMap.set(item.external_code, item);
    const staleCandidates = recentExisting
      .filter((item) => needsEnrichment(item, refreshBefore))
      .map((item) => item.external_code);

    const candidateSet = new Set(
      (resumeCodes ?? [...backlogCandidates, ...listingCandidates, ...staleCandidates]).filter((code) =>
        needsEnrichment(existingMap.get(code), refreshBefore),
      ),
    );
    const candidates = [...candidateSet].sort((a, b) => compareCandidates(a, b, existingMap));
    // Detalles que la política anterior (refresco cada 12 h) habría pedido y ésta no.
    const legacyRefreshBefore = Date.now() - env.SYNC_FALLBACK_REFRESH_HOURS * 3_600_000;
    const detailsAvoided = recentExisting.filter(
      (item) =>
        item.enrichment_status === "complete" &&
        !candidateSet.has(item.external_code) &&
        needsEnrichment({ ...item, next_enrichment_at: null }, legacyRefreshBefore),
    ).length;
    const processed = new Set<string>();
    let cursor = 0;
    let attempted = 0;
    let stopRequested = rateLimited || budget.used >= budget.maximum;

    await updateRun(client, runId, {
      records_received: received,
      api_requests: budget.used,
      checkpoint: { phase: "details", processed: 0, total: candidates.length, remainingCodes: candidates },
    });

    const worker = async () => {
      while (true) {
        if (stopRequested) return;
        const index = cursor;
        cursor += 1;
        const code = candidates[index];
        if (!code) return;
        let succeeded = false;
        try {
          const raw = await api.detailByCode(code);
          if (!raw) throw new Error("ChileCompra no entregó detalle para el código.");
          const normalized = normalizeDetail(raw);
          if (!normalized) throw new Error("El detalle no contiene Fechas.FechaPublicacion.");
          const payload = {
            ...normalized,
            source: "detail",
            next_enrichment_at:
              normalized.enrichment_status === "partial" ? nextRefreshForPartial(refreshHours) : null,
            // B-6: copia cruda opcional y siempre sin datos personales.
            ...(env.SYNC_STORE_RAW === "true" ? { raw: sanitizeRawDetail(raw) } : {}),
          };
          const { data, error } = await client.rpc("ingest_tender", { p_tender: payload });
          if (error) throw new Error(`Falló el UPSERT transaccional: ${error.message}`);
          const result = (data ?? {}) as { outcome?: string; events?: string[] };
          if (result.outcome === "unchanged") unchanged += 1;
          else if (result.outcome === "inserted") inserted += 1;
          else updated += 1;
          for (const kind of result.events ?? []) eventsByKind[kind] = (eventsByKind[kind] ?? 0) + 1;
          addCoverage(coverage, normalized);
          succeeded = true;
        } catch (error) {
          const message = safeError(error);
          failures.push({ code, error: message });
          countError(error);
          console.error(`[sync] ${code}: ${message}`);
          if (error instanceof BudgetExceededError) {
            stopRequested = true;
            return;
          }
          if (error instanceof TicketInvalidError) {
            fatalError = error;
            stopRequested = true;
            return;
          }
          failed += 1;
          if (shouldStopRun(error)) {
            rateLimited = true;
            stopRequested = true;
          }
          // Los errores sistémicos (429, 10500, 401/403) no penalizan al código: no suman intentos
          // ni lo acercan al estado terminal `abandoned`.
          if (!isSystemicError(error)) {
            try {
              const updatedState = await recordEnrichmentFailure(
                client,
                existingMap.get(code),
                code,
                message,
                env.SYNC_MAX_ENRICHMENT_ATTEMPTS,
              );
              if (updatedState.enrichment_status === "abandoned") abandoned += 1;
              existingMap.set(code, updatedState);
            } catch (persistenceError) {
              const persistenceMessage = safeError(persistenceError);
              failures.push({ code, error: persistenceMessage });
              console.error(`[sync] ${code}: ${persistenceMessage}`);
            }
          }
        } finally {
          if (succeeded) processed.add(code);
          attempted += 1;
          if (attempted % 25 === 0 || attempted === candidates.length) {
            await updateRun(client, runId, {
              records_inserted: inserted,
              records_updated: updated,
              records_failed: failed,
              api_requests: budget.used,
              checkpoint: {
                phase: "details",
                processed: processed.size,
                attempted,
                total: candidates.length,
                lastCode: code,
                remainingCodes: candidates.filter((candidate) => !processed.has(candidate)),
              },
            });
          }
        }
      }
    };

    await Promise.all(Array.from({ length: env.SYNC_CONCURRENCY }, () => worker()));
    if (fatalError) throw fatalError;

    const remainingCodes = candidates.filter((code) => !processed.has(code));
    const status = failed === 0 && remainingCodes.length === 0 ? "success" : "partial";
    const { error: cleanupError } = await client.rpc("cleanup_old_tenders", {
      p_retention_days: env.DATA_RETENTION_DAYS,
      p_stub_retention_days: env.SYNC_STUB_RETENTION_DAYS,
    });
    if (cleanupError) failures.push({ code: "cleanup", error: safeError(cleanupError) });
    const { error: rawCleanupError } = await client.rpc("cleanup_raw_payloads", {
      p_retention_days: env.SYNC_RAW_RETENTION_DAYS,
    });
    if (rawCleanupError) failures.push({ code: "cleanup_raw", error: safeError(rawCleanupError) });

    const requestSummary = api.stats.summary();
    const otherRequests = await requestsTodayExcluding(client, runId);
    // B-10: invalida la caché de la app sólo cuando la carga dejó datos nuevos utilizables.
    const revalidation = inserted + updated > 0 ? await requestRevalidation(env) : "skipped";
    await updateRun(client, runId, {
      finished_at: new Date().toISOString(),
      status,
      records_received: received,
      records_inserted: inserted,
      records_updated: updated,
      records_failed: failed,
      api_requests: budget.used,
      error_message: failures.length ? failures.slice(0, 20).map((item) => `${item.code}: ${item.error}`).join("\n") : null,
      checkpoint: { phase: "finished", processed: processed.size, attempted, total: candidates.length, remainingCodes },
      metadata: {
        days,
        failureCount: failures.length,
        listFailureCount,
        rateLimited,
        abandoned,
        backlogCandidates: backlogCandidates.length,
        retentionDays: env.DATA_RETENTION_DAYS,
        refreshHours,
        activeListing,
        listingSnapshot,
        outcomes: { inserted, updated, unchanged },
        // Escrituras evitadas: detalles idénticos que sólo actualizaron campos de seguimiento.
        writesAvoided: unchanged,
        // Detalles que el refresco fijo de 12 h habría pedido y el listado `activas` hizo innecesarios.
        detailsAvoided,
        events: eventsByKind,
        errorsByKind,
        coverage: coveragePercent(coverage),
        requests: requestSummary,
        requestsToday: otherRequests === null ? null : otherRequests + budget.used,
        revalidation,
      },
    });
    console.log(
      `[sync] ${status}: recibidas=${received}, insertadas=${inserted}, actualizadas=${updated}, sin cambios=${unchanged}, ` +
        `fallidas=${failed}, abandonadas=${abandoned}, solicitudes=${budget.used}, evitadas=${detailsAvoided}, ` +
        `eventos=${JSON.stringify(eventsByKind)}, activas=${JSON.stringify(activeListing)}`,
    );
  } catch (error) {
    const message = safeError(error);
    countError(error);
    await updateRun(client, runId, {
      finished_at: new Date().toISOString(),
      status: "failed",
      records_received: received,
      records_inserted: inserted,
      records_updated: updated,
      records_failed: failed + 1,
      api_requests: budget.used,
      error_message: message,
      metadata: { days, fatal: true, errorsByKind, activeListing, requests: api.stats.summary() },
    });
    throw error;
  }
}

main().catch((error) => {
  console.error(`[sync] Error fatal: ${safeError(error)}`);
  process.exitCode = 1;
});
