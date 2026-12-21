import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  BudgetExceededError,
  ChileCompraClient,
  isChileCompraRateLimitError,
  RequestBudget,
} from "../src/lib/chilecompra/client";
import {
  normalizeDetail,
  normalizeListItem,
  parseChileCompraDate,
} from "../src/lib/chilecompra/normalizer";
import {
  canAttemptEnrichment,
  nextEnrichmentRetryAt,
} from "../src/lib/chilecompra/retry";
import { assertSyncEnv } from "../src/lib/env";
import { createServiceClient } from "../src/lib/supabase";
import { publicDateWindow, santiagoDateKey, shiftDateKey } from "../src/lib/time";

if (existsSync(".env.local")) loadEnvFile(".env.local");

type CliOptions = { days?: number; resumeRunId?: string };
type ExistingTender = {
  external_code: string;
  enrichment_status: string;
  enrichment_attempts: number;
  created_at: string;
  last_enriched_at: string | null;
  next_enrichment_at: string | null;
  published_at: string | null;
};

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
  return message.replace(/ticket=[^&\s]+/gi, "ticket=[REDACTED]").slice(0, 1000);
}

async function selectExisting(client: SupabaseClient, codes: string[]): Promise<ExistingTender[]> {
  const result: ExistingTender[] = [];
  for (const batch of chunks(codes, 300)) {
    const { data, error } = await client
      .from("tenders")
      .select("external_code,enrichment_status,enrichment_attempts,created_at,last_enriched_at,next_enrichment_at,published_at")
      .in("external_code", batch);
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
      .select("external_code,enrichment_status,enrichment_attempts,created_at,last_enriched_at,next_enrichment_at,published_at")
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

function needsEnrichment(item: ExistingTender | undefined, refreshBefore: number, now = new Date()): boolean {
  if (!item) return true;
  if (!canAttemptEnrichment(item.next_enrichment_at, now)) return false;
  return (
    item.enrichment_status !== "complete" ||
    !item.last_enriched_at ||
    new Date(item.last_enriched_at).getTime() < refreshBefore
  );
}

async function recordEnrichmentFailure(
  client: SupabaseClient,
  current: ExistingTender | undefined,
  code: string,
  message: string,
): Promise<ExistingTender> {
  const attempts = (current?.enrichment_attempts ?? 0) + 1;
  const attemptedAt = new Date();
  const values = {
    enrichment_status: current?.enrichment_status === "complete" ? "complete" : "failed",
    enrichment_attempts: attempts,
    last_enrichment_attempt_at: attemptedAt.toISOString(),
    next_enrichment_at: nextEnrichmentRetryAt(attempts, attemptedAt),
    last_enrichment_error: message,
  };
  const { error } = await client.from("tenders").update(values).eq("external_code", code);
  if (error) throw new Error(`No se pudo guardar el cooldown de ${code}: ${error.message}`);
  return {
    external_code: code,
    enrichment_status: values.enrichment_status,
    enrichment_attempts: attempts,
    created_at: current?.created_at ?? attemptedAt.toISOString(),
    last_enriched_at: current?.last_enriched_at ?? null,
    next_enrichment_at: values.next_enrichment_at,
    published_at: current?.published_at ?? null,
  };
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const env = assertSyncEnv();
  const client = createServiceClient();
  const budget = new RequestBudget(env.SYNC_REQUEST_BUDGET);
  const api = new ChileCompraClient({
    ticket: env.MERCADO_PUBLICO_TICKET,
    budget,
    requestIntervalMs: env.SYNC_REQUEST_INTERVAL_MS,
    timeoutMs: env.SYNC_REQUEST_TIMEOUT_MS,
    retryAttempts: env.SYNC_RETRY_ATTEMPTS,
  });
  const days = cli.days ?? env.SYNC_LOOKBACK_DAYS;
  const mode = cli.resumeRunId ? "resume" : days >= 7 ? "initial" : "incremental";
  const { data: created, error: createError } = await client
    .from("sync_runs")
    .insert({
      mode,
      api_budget: budget.maximum,
      metadata: { days, publicationWindowDays: env.SYNC_PUBLICATION_WINDOW_DAYS },
    })
    .select("id")
    .single();
  if (createError || !created) throw new Error(`No se pudo iniciar sync_runs: ${createError?.message}`);
  const runId = String(created.id);

  let received = 0;
  let inserted = 0;
  let updated = 0;
  let failed = 0;
  let listFailureCount = 0;
  let rateLimited = false;
  const failures: Array<{ code: string; error: string }> = [];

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

    const today = santiagoDateKey();
    const dates = Array.from({ length: days }, (_, index) => shiftDateKey(today, -index));
    const listItems = new Map<string, ReturnType<typeof normalizeListItem>>();

    if (!resumeCodes) {
      for (const date of dates) {
        try {
          const rows = await api.listByDate(date);
          for (const row of rows) {
            try {
              const normalized = normalizeListItem(row);
              listItems.set(normalized.external_code, normalized);
            } catch (error) {
              failed += 1;
              failures.push({ code: `fecha:${date}`, error: safeError(error) });
            }
          }
          await updateRun(client, runId, {
            api_requests: budget.used,
            checkpoint: { phase: "extract", lastDate: date, datesProcessed: dates.indexOf(date) + 1 },
          });
        } catch (error) {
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
          if (error instanceof BudgetExceededError || rateLimited) break;
        }
      }
    }

    received = listItems.size || resumeCodes?.length || 0;
    const existing = await selectExisting(client, resumeCodes ?? [...listItems.keys()]);
    const existingMap = new Map(existing.map((item) => [item.external_code, item]));
    const backlog = cli.resumeRunId ? [] : await selectEnrichmentBacklog(client);
    for (const item of backlog) existingMap.set(item.external_code, item);

    for (const batch of chunks([...listItems.values()], 500)) {
      const stubs = batch.map((item) => ({
        ...item,
        enrichment_status: existingMap.get(item.external_code)?.enrichment_status ?? "pending",
      }));
      const { error } = await client.from("tenders").upsert(stubs, { onConflict: "external_code" });
      if (error) throw new Error(`No se pudieron guardar registros base: ${error.message}`);
    }

    const refreshBefore = Date.now() - env.SYNC_DETAIL_REFRESH_HOURS * 3_600_000;
    const listingCandidates = [...listItems.keys()].filter((code) =>
      needsEnrichment(existingMap.get(code), refreshBefore),
    );
    const backlogCandidates = backlog
      .filter((item) => needsEnrichment(item, refreshBefore))
      .map((item) => item.external_code);

    const publicWindow = publicDateWindow();
    const { data: staleRows, error: staleError } = await client
      .from("tenders")
      .select("external_code,enrichment_status,enrichment_attempts,created_at,last_enriched_at,next_enrichment_at,published_at")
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
    const candidates = [...candidateSet].sort((a, b) => {
      const aPending = existingMap.get(a)?.enrichment_status !== "complete";
      const bPending = existingMap.get(b)?.enrichment_status !== "complete";
      const aCreated = existingMap.get(a)?.created_at;
      const bCreated = existingMap.get(b)?.created_at;
      return (
        Number(bPending) - Number(aPending) ||
        (aCreated ? new Date(aCreated).getTime() : Number.MAX_SAFE_INTEGER) -
          (bCreated ? new Date(bCreated).getTime() : Number.MAX_SAFE_INTEGER) ||
        a.localeCompare(b)
      );
    });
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
          const { error } = await client.rpc("ingest_tender", { p_tender: normalized });
          if (error) throw new Error(`Falló el UPSERT transaccional: ${error.message}`);
          if (existingMap.has(code)) updated += 1;
          else inserted += 1;
          succeeded = true;
        } catch (error) {
          const message = safeError(error);
          failures.push({ code, error: message });
          console.error(`[sync] ${code}: ${message}`);
          if (error instanceof BudgetExceededError) {
            stopRequested = true;
            return;
          }
          failed += 1;
          try {
            const updatedState = await recordEnrichmentFailure(
              client,
              existingMap.get(code),
              code,
              message,
            );
            existingMap.set(code, updatedState);
          } catch (persistenceError) {
            const persistenceMessage = safeError(persistenceError);
            failures.push({ code, error: persistenceMessage });
            console.error(`[sync] ${code}: ${persistenceMessage}`);
          }
          if (isChileCompraRateLimitError(error)) {
            rateLimited = true;
            stopRequested = true;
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
    const remainingCodes = candidates.filter((code) => !processed.has(code));
    const status = failed === 0 && remainingCodes.length === 0 ? "success" : "partial";
    const { error: cleanupError } = await client.rpc("cleanup_old_tenders", {
      p_retention_days: env.DATA_RETENTION_DAYS,
    });
    if (cleanupError) failures.push({ code: "cleanup", error: cleanupError.message });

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
        backlogCandidates: backlogCandidates.length,
        retentionDays: env.DATA_RETENTION_DAYS,
      },
    });
    console.log(
      `[sync] ${status}: recibidas=${received}, insertadas=${inserted}, actualizadas=${updated}, fallidas=${failed}, solicitudes=${budget.used}`,
    );
  } catch (error) {
    const message = safeError(error);
    await updateRun(client, runId, {
      finished_at: new Date().toISOString(),
      status: "failed",
      records_received: received,
      records_inserted: inserted,
      records_updated: updated,
      records_failed: failed + 1,
      api_requests: budget.used,
      error_message: message,
    });
    throw error;
  }
}

main().catch((error) => {
  console.error(`[sync] Error fatal: ${safeError(error)}`);
  process.exitCode = 1;
});
