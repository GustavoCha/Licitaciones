/**
 * Sincronización de Compra Ágil (API Mercado Público v2). Corre después de la de licitaciones,
 * con el mismo candado y ticket, y presupuesto propio:
 *
 * 1. Listado: cambios desde el cursor (o una foto de las publicadas; ver compra-agil-plan.ts).
 * 2. Códigos conocidos: `apply_listing_snapshot` actualiza título, estado y cierre (con eventos) y
 *    marca para detalle lo que cambió. Códigos nuevos: `ingest_tender` con los datos del listado.
 * 3. Detalle (productos UNSPSC, entrega, presupuesto) sólo de las abiertas, con el presupuesto que
 *    quede. Nunca se guardan los proveedores que cotizan.
 * 4. Cursor, retención propia y registro en `sync_runs` (fuente `compra_agil`).
 *
 * Uso: `npm run sync:compra-agil [-- --dry-run] [--backfill=7] [--budget=500] [--max-pages=N]
 * [--max-details=N]`. `--dry-run` consulta la API y normaliza sin escribir en la base.
 */
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

import type { SupabaseClient } from "@supabase/supabase-js";

import { BudgetExceededError, RequestBudget, shouldStopRun, TicketInvalidError } from "../src/lib/chilecompra/client";
import {
  CompraAgilClient,
  isOpenCompraAgil,
  normalizeCompraAgilDetail,
  normalizeCompraAgilListItem,
} from "../src/lib/chilecompra/compra-agil";
import { errorKind, isChileCompraRateLimitError } from "../src/lib/chilecompra/errors";
import type { NormalizedTender } from "../src/lib/chilecompra/normalizer";
import { parseChileCompraDate } from "../src/lib/chilecompra/normalizer";
import { assertSyncEnv } from "../src/lib/env";
import { createServiceClient } from "../src/lib/supabase";
import {
  planCompraAgilRun,
  selectDetailCandidates,
  SNAPSHOT_MIN_BUDGET,
  splitWindow,
  type CompraAgilPlan,
  type DetailCandidate,
  type ListWindow,
} from "../src/lib/sync/compra-agil-plan";
import { enrichmentFailureState, isSystemicError, nextRefreshForPartial } from "../src/lib/sync/policy";
import { publicDateWindow } from "../src/lib/time";
import {
  acquireLock,
  chunks,
  lockHolder,
  refreshNotifications,
  releaseLock,
  requestRevalidation,
  requestsTodayExcluding,
  safeError,
} from "./sync-common";

if (existsSync(".env.local")) loadEnvFile(".env.local");

const LOG = "[compra-agil]";
/** Un detalle sin productos se vuelve a pedir al día siguiente, no en cada ejecución. */
const PARTIAL_REFRESH_HOURS = 24;
/** No se gasta un detalle en compras que cierran en menos de esto. */
const MIN_REMAINING_MS = 30 * 60_000;

type Env = ReturnType<typeof assertSyncEnv>;
type Cli = { dryRun: boolean; backfillDays?: number; budget?: number; maxPages?: number; maxDetails?: number };

function intArg(name: string, value: string | undefined, min: number, max: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) throw new Error(`--${name} debe ser un entero entre ${min} y ${max}.`);
  return parsed;
}

function parseArgs(args: string[]): Cli {
  const cli: Cli = { dryRun: false };
  for (const arg of args) {
    const [name, value] = arg.replace(/^--/, "").split("=");
    if (name === "dry-run") cli.dryRun = true;
    else if (name === "backfill") cli.backfillDays = value === undefined ? 7 : intArg(name, value, 1, 7);
    else if (name === "budget") cli.budget = intArg(name, value, 2, 9999);
    else if (name === "max-pages") cli.maxPages = intArg(name, value, 1, 1000);
    else if (name === "max-details") cli.maxDetails = intArg(name, value, 0, 9999);
    else throw new Error(`Opción desconocida: ${arg}`);
  }
  return cli;
}

/**
 * Resultado del listado: filas normalizadas por código, qué ventanas se recorrieron completas
 * (`completed[i]`) y si todas lo hicieron.
 */
type Listing = {
  rows: Map<string, NormalizedTender>;
  complete: boolean;
  completed: boolean[];
  pages: number;
  invalid: number;
  stopError: unknown;
};

/** `shouldStart` decide justo antes de cada ventana si vale la pena empezarla (presupuesto). */
async function listWindows(
  api: CompraAgilClient,
  windows: ListWindow[],
  maxPages = Infinity,
  shouldStart: (window: ListWindow, index: number) => boolean = () => true,
): Promise<Listing> {
  const listing: Listing = {
    rows: new Map(),
    complete: true,
    completed: windows.map(() => false),
    pages: 0,
    invalid: 0,
    stopError: null,
  };
  const collect = (items: unknown[]) => {
    for (const item of items) {
      try {
        const row = normalizeCompraAgilListItem(item);
        if (row) listing.rows.set(row.external_code, row);
        else listing.invalid += 1;
      } catch {
        listing.invalid += 1;
      }
    }
  };
  const query = (window: ListWindow, page: number) => ({
    ...(window.by === "changed"
      ? { changedFrom: window.from, changedTo: window.to }
      : { publishedFrom: window.from, publishedTo: window.to }),
    states: window.states,
    orderBy: window.by === "changed" ? ("FechaUltimaModificacion" as const) : ("FechaPublicacion" as const),
    page,
  });

  const visit = async (window: ListWindow): Promise<boolean> => {
    if (listing.pages >= maxPages) return false;
    const first = await api.list(query(window, 1));
    listing.pages += 1;
    const halves = splitWindow(window, first.totalResults);
    if (halves) {
      for (const half of halves) if (!(await visit(half))) return false;
      return true;
    }
    collect(first.items);
    for (let page = 2; page <= Math.min(first.totalPages, 200); page += 1) {
      if (listing.pages >= maxPages) return false;
      collect((await api.list(query(window, page))).items);
      listing.pages += 1;
    }
    return true;
  };

  try {
    for (const [index, window] of windows.entries()) {
      if (!shouldStart(window, index)) {
        listing.complete = false;
        continue;
      }
      if (!(await visit(window))) {
        listing.complete = false;
        break;
      }
      listing.completed[index] = true;
    }
  } catch (error) {
    if (error instanceof TicketInvalidError) throw error;
    listing.complete = false;
    listing.stopError = error;
  }
  return listing;
}

// --- Ensayo sin escritura ---------------------------------------------------------------------

async function dryRun(cli: Cli, env: Env) {
  const budget = new RequestBudget(cli.budget ?? 20);
  const api = new CompraAgilClient({
    ticket: env.MERCADO_PUBLICO_TICKET,
    budget,
    requestIntervalMs: env.CA_REQUEST_INTERVAL_MS,
    timeoutMs: env.CA_REQUEST_TIMEOUT_MS,
    retryAttempts: env.SYNC_RETRY_ATTEMPTS,
  });
  const now = new Date();
  const plan = planCompraAgilRun({
    now,
    cursor: new Date(now.getTime() - 60 * 60_000),
    lastSnapshotAt: now,
    overlapMinutes: env.CA_OVERLAP_MINUTES,
    snapshotHours: env.CA_SNAPSHOT_HOURS,
    backfillDays: cli.backfillDays,
  });
  const listing = await listWindows(api, plan.windows, cli.maxPages ?? 4);
  const rows = [...listing.rows.values()];
  const count = (values: Array<string | number | null>) =>
    values.reduce<Record<string, number>>((acc, value) => ({ ...acc, [String(value)]: (acc[String(value)] ?? 0) + 1 }), {});
  console.log(
    JSON.stringify(
      {
        windows: plan.windows.map((w) => ({ by: w.by, from: w.from.toISOString(), to: w.to.toISOString(), states: w.states })),
        pages: listing.pages,
        complete: listing.complete,
        stop: listing.stopError ? safeError(listing.stopError) : null,
        rows: rows.length,
        invalid: listing.invalid,
        open: rows.filter((row) => isOpenCompraAgil(row, now)).length,
        status: count(rows.map((row) => `${row.status_code}:${row.status}`)),
        regions: count(rows.map((row) => row.region)),
        currency: count(rows.map((row) => row.currency)),
        withoutAmount: rows.filter((row) => row.estimated_amount === null).length,
        withoutClosing: rows.filter((row) => !row.closing_at).length,
        publishedAfterNow: rows.filter((row) => Date.parse(row.published_at) > now.getTime()).length,
      },
      null,
      2,
    ),
  );
  const sample = rows.filter((row) => isOpenCompraAgil(row, now)).slice(0, cli.maxDetails ?? 3);
  for (const row of sample) {
    try {
      const detail = normalizeCompraAgilDetail(await api.detail(row.external_code));
      if (!detail) {
        console.log(`${row.external_code}: detalle sin fecha de publicación`);
        continue;
      }
      const { detail_hash: _hash, ...visible } = detail;
      void _hash;
      console.log(JSON.stringify({ ...visible, description: visible.description?.slice(0, 120) ?? null }, null, 2));
    } catch (error) {
      console.log(`${row.external_code}: ${safeError(error)}`);
    }
  }
  console.log(`${LOG} ensayo: solicitudes=${budget.used}, latencias=${JSON.stringify(api.stats.summary())}`);
}

// --- Ejecución real ---------------------------------------------------------------------------

type CursorRow = { synced_until: string | null; last_snapshot_at: string | null };

async function readCursor(client: SupabaseClient): Promise<CursorRow | null> {
  const { data, error } = await client
    .from("source_cursors")
    .select("synced_until,last_snapshot_at")
    .eq("source", "compra_agil")
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer el cursor (¿falta la migración 202612220007?): ${error.message}`);
  return (data as CursorRow | null) ?? null;
}

async function writeCursor(client: SupabaseClient, values: Record<string, unknown>) {
  const { error } = await client
    .from("source_cursors")
    .upsert({ source: "compra_agil", updated_at: new Date().toISOString(), ...values }, { onConflict: "source" });
  if (error) throw new Error(`No se pudo guardar el cursor: ${error.message}`);
}

async function existingCodes(client: SupabaseClient, codes: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const batch of chunks(codes, 300)) {
    const { data, error } = await client.from("tenders").select("external_code").in("external_code", batch);
    if (error) throw new Error(`No se pudo leer el estado previo: ${error.message}`);
    for (const row of data ?? []) found.add(String((row as { external_code: string }).external_code));
  }
  return found;
}

type SnapshotResult = { received: number; matched: number; changed: number; inserted: number; events: number };

async function applySnapshot(client: SupabaseClient, rows: NormalizedTender[]): Promise<SnapshotResult> {
  const total: SnapshotResult = { received: 0, matched: 0, changed: 0, inserted: 0, events: 0 };
  for (const batch of chunks(rows, 2000)) {
    const { data, error } = await client.rpc("apply_listing_snapshot", {
      p_rows: batch.map((row) => ({
        external_code: row.external_code,
        title: row.title,
        status: row.status,
        status_code: row.status_code,
        closing_at: row.closing_at,
        official_url: row.official_url,
      })),
      p_source: "listing",
      p_insert_unknown: false,
    });
    if (error) throw new Error(`No se pudo aplicar el listado: ${error.message}`);
    const part = (data ?? {}) as Partial<SnapshotResult>;
    for (const key of Object.keys(total) as Array<keyof SnapshotResult>) total[key] += Number(part[key] ?? 0);
  }
  return total;
}

async function selectOpenForDetail(client: SupabaseClient, now: Date): Promise<DetailCandidate[]> {
  const windowStart = parseChileCompraDate(`${publicDateWindow(now).from}T00:00:00`)!;
  const result: DetailCandidate[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await client
      .from("tenders")
      .select("external_code,enrichment_status,enrichment_attempts,next_enrichment_at,closing_at")
      .eq("mechanism", "compra_agil")
      .eq("status_code", 5)
      .gt("closing_at", new Date(now.getTime() + MIN_REMAINING_MS).toISOString())
      .gte("published_at", windowStart)
      .neq("enrichment_status", "abandoned")
      .order("external_code", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`No se pudo leer la cola de detalles: ${error.message}`);
    const page = (data ?? []) as DetailCandidate[];
    result.push(...page);
    if (page.length < 1000) return result;
  }
}

async function updateRun(client: SupabaseClient, runId: string, values: Record<string, unknown>) {
  const { error } = await client.from("sync_runs").update(values).eq("id", runId);
  if (error) throw new Error(`No se pudo actualizar sync_runs: ${error.message}`);
}

async function run(cli: Cli, env: Env, client: SupabaseClient) {
  const usedToday = (await requestsTodayExcluding(client, null)) ?? 0;
  const allowed = Math.min(cli.budget ?? env.CA_REQUEST_BUDGET, env.SYNC_DAILY_REQUEST_CAP - usedToday);
  if (allowed < 2) {
    console.log(`${LOG} Se alcanzó el techo diario de solicitudes (${usedToday}/${env.SYNC_DAILY_REQUEST_CAP}); se omite.`);
    return;
  }
  // Tope por solicitudes y por tiempo: el run termina ordenado dentro del timeout del workflow.
  const budget = new RequestBudget(allowed, {
    deadline: Date.now() + env.CA_MAX_MINUTES * 60_000,
    msPerRequest: env.CA_REQUEST_INTERVAL_MS,
  });
  const api = new CompraAgilClient({
    ticket: env.MERCADO_PUBLICO_TICKET,
    budget,
    requestIntervalMs: env.CA_REQUEST_INTERVAL_MS,
    timeoutMs: env.CA_REQUEST_TIMEOUT_MS,
    retryAttempts: env.SYNC_RETRY_ATTEMPTS,
  });

  const now = new Date();
  const cursor = await readCursor(client);
  const plan: CompraAgilPlan = planCompraAgilRun({
    now,
    cursor: cursor?.synced_until ? new Date(cursor.synced_until) : null,
    lastSnapshotAt: cursor?.last_snapshot_at ? new Date(cursor.last_snapshot_at) : null,
    overlapMinutes: env.CA_OVERLAP_MINUTES,
    snapshotHours: env.CA_SNAPSHOT_HOURS,
    backfillDays: cli.backfillDays,
  });
  const planSummary = plan.windows.map((w) => ({ by: w.by, from: w.from.toISOString(), to: w.to.toISOString(), states: w.states }));

  const { data: created, error: createError } = await client
    .from("sync_runs")
    .insert({ source: "compra_agil", mode: plan.mode, api_budget: allowed, metadata: { windows: planSummary } })
    .select("id")
    .single();
  if (createError || !created) throw new Error(`No se pudo iniciar sync_runs: ${createError?.message}`);
  const runId = String(created.id);

  let inserted = 0;
  let updated = 0;
  let unchanged = 0;
  let failed = 0;
  let abandoned = 0;
  let rateLimited = false;
  const failures: Array<{ code: string; error: string }> = [];
  const errorsByKind: Record<string, number> = {};
  const eventsByKind: Record<string, number> = {};
  const countError = (error: unknown) => {
    const kind = errorKind(error);
    errorsByKind[kind] = (errorsByKind[kind] ?? 0) + 1;
  };

  try {
    // 1. Listado. En modo incremental la foto diaria (segunda ventana) sólo empieza si queda
    //    presupuesto para terminarla; si no, sigue pendiente sin bloquear el cursor.
    const listing = await listWindows(
      api,
      plan.windows,
      cli.maxPages,
      (_window, index) => plan.mode === "initial" || index === 0 || budget.remaining >= SNAPSHOT_MIN_BUDGET,
    );
    // El cursor avanza si se completó el incremental (o, al arrancar, la foto o la carga por días).
    const cursorDone = plan.mode === "initial" ? listing.complete : listing.completed[0] === true;
    const snapshotDone = plan.snapshot && (plan.mode === "initial" ? listing.complete : listing.completed[1] === true);
    if (listing.stopError) {
      countError(listing.stopError);
      failures.push({ code: "listado", error: safeError(listing.stopError) });
      rateLimited = isChileCompraRateLimitError(listing.stopError);
      console.error(`${LOG} listado: ${safeError(listing.stopError)}`);
    }
    const rows = [...listing.rows.values()];
    await updateRun(client, runId, {
      records_received: rows.length,
      api_requests: budget.used,
      checkpoint: { phase: "listing", pages: listing.pages, complete: listing.complete },
    });

    // 2. Conocidas: título, estado y cierre (con eventos). Nuevas: registro completo del listado.
    const known = await existingCodes(client, rows.map((row) => row.external_code));
    const snapshot = await applySnapshot(client, rows.filter((row) => known.has(row.external_code)));
    for (const row of rows.filter((item) => !known.has(item.external_code))) {
      const { data, error } = await client.rpc("ingest_tender", {
        p_tender: { ...row, source: "listing", next_enrichment_at: null },
      });
      if (error) {
        failed += 1;
        failures.push({ code: row.external_code, error: safeError(error) });
        continue;
      }
      if ((data as { outcome?: string } | null)?.outcome === "inserted") inserted += 1;
    }

    // 3. Detalles de las abiertas con el presupuesto restante.
    const stopDetails = rateLimited || (listing.stopError !== null && shouldStopRun(listing.stopError));
    const detailLimit = Math.min(budget.remaining, cli.maxDetails ?? Infinity);
    const candidates = stopDetails ? [] : selectDetailCandidates(await selectOpenForDetail(client, now), now, detailLimit);
    const states = new Map(candidates.map((candidate) => [candidate.external_code, candidate]));
    let detailsDone = 0;
    for (const candidate of candidates) {
      const code = candidate.external_code;
      try {
        const raw = await api.detail(code);
        if (!raw) throw new Error("Compra Ágil no entregó detalle para el código.");
        const normalized = normalizeCompraAgilDetail(raw);
        if (!normalized) throw new Error("El detalle no trae fecha de publicación.");
        const { data, error } = await client.rpc("ingest_tender", {
          p_tender: {
            ...normalized,
            source: "detail",
            next_enrichment_at:
              normalized.enrichment_status === "partial" ? nextRefreshForPartial(PARTIAL_REFRESH_HOURS) : null,
          },
        });
        if (error) throw new Error(`Falló el UPSERT transaccional: ${error.message}`);
        const result = (data ?? {}) as { outcome?: string; events?: string[] };
        if (result.outcome === "unchanged") unchanged += 1;
        else updated += 1;
        for (const kind of result.events ?? []) eventsByKind[kind] = (eventsByKind[kind] ?? 0) + 1;
        detailsDone += 1;
      } catch (error) {
        if (error instanceof TicketInvalidError) throw error;
        if (error instanceof BudgetExceededError) break;
        const message = safeError(error);
        countError(error);
        failures.push({ code, error: message });
        failed += 1;
        if (shouldStopRun(error)) {
          rateLimited ||= isChileCompraRateLimitError(error);
          break;
        }
        if (!isSystemicError(error)) {
          const next = enrichmentFailureState(states.get(code), env.SYNC_MAX_ENRICHMENT_ATTEMPTS);
          if (next.enrichment_status === "abandoned") abandoned += 1;
          const { error: persistError } = await client
            .from("tenders")
            .update({ ...next, last_enrichment_attempt_at: new Date().toISOString(), last_enrichment_error: message })
            .eq("external_code", code);
          if (persistError) failures.push({ code, error: safeError(persistError) });
        }
      }
    }

    // 4. Cursor (sólo con el listado necesario completo), retención y cierre.
    if (cursorDone) {
      await writeCursor(client, {
        synced_until: plan.syncedUntil.toISOString(),
        last_success_at: new Date().toISOString(),
        ...(snapshotDone ? { last_snapshot_at: plan.syncedUntil.toISOString() } : {}),
        last_error: null,
      });
    } else {
      await writeCursor(client, { last_error: failures[0]?.error ?? "Listado incompleto (presupuesto agotado)." });
    }
    const { data: cleaned, error: cleanupError } = await client.rpc("cleanup_compras_agiles", {
      p_retention_days: env.CA_RETENTION_DAYS,
    });
    if (cleanupError) failures.push({ code: "cleanup", error: safeError(cleanupError) });
    const notifications = await refreshNotifications(client, failures);

    const remaining = Math.max(0, candidates.length - detailsDone);
    const status = cursorDone && failed === 0 && remaining === 0 ? "success" : "partial";
    const otherRequests = await requestsTodayExcluding(client, runId);
    const revalidation =
      inserted + updated + snapshot.changed > 0 ? await requestRevalidation(env.REVALIDATE_SECRET) : "skipped";
    await updateRun(client, runId, {
      finished_at: new Date().toISOString(),
      status,
      records_received: rows.length,
      records_inserted: inserted,
      records_updated: updated + snapshot.changed,
      records_failed: failed,
      api_requests: budget.used,
      error_message: failures.length ? failures.slice(0, 20).map((item) => `${item.code}: ${item.error}`).join("\n") : null,
      checkpoint: { phase: "finished", pages: listing.pages, complete: listing.complete, detailsDone, remaining },
      metadata: {
        windows: planSummary,
        notifications,
        snapshot: plan.snapshot ? (snapshotDone ? "done" : "pending") : "not_due",
        listingComplete: listing.complete,
        cursorAdvanced: cursorDone,
        invalid: listing.invalid,
        listingSnapshot: snapshot,
        details: { attempted: candidates.length, done: detailsDone, unchanged, abandoned },
        cleaned: cleaned ?? null,
        rateLimited,
        events: eventsByKind,
        errorsByKind,
        requests: api.stats.summary(),
        timeLimitReached: budget.expired,
        requestsToday: otherRequests === null ? null : otherRequests + budget.used,
        revalidation,
      },
    });
    console.log(
      `${LOG} ${status}: listadas=${rows.length} (páginas=${listing.pages}, completo=${listing.complete}), nuevas=${inserted}, ` +
        `cambios=${snapshot.changed}, detalles=${detailsDone}/${candidates.length}, sin cambios=${unchanged}, fallidas=${failed}, ` +
        `eliminadas=${cleaned ?? 0}, solicitudes=${budget.used}/${allowed}, eventos=${JSON.stringify(eventsByKind)}`,
    );
  } catch (error) {
    const message = safeError(error);
    countError(error);
    await updateRun(client, runId, {
      finished_at: new Date().toISOString(),
      status: "failed",
      records_inserted: inserted,
      records_updated: updated,
      records_failed: failed + 1,
      api_requests: budget.used,
      error_message: message,
      metadata: { windows: planSummary, fatal: true, errorsByKind, requests: api.stats.summary() },
    }).catch(() => undefined);
    await writeCursor(client, { last_error: message }).catch(() => undefined);
    throw error;
  }
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const env = assertSyncEnv();
  if (cli.dryRun) {
    await dryRun(cli, env);
    return;
  }
  const client = createServiceClient();
  const holder = lockHolder();
  if (!(await acquireLock(client, holder, env.SYNC_LOCK_TTL_SECONDS))) {
    console.log(`${LOG} Otra sincronización está en curso con este proyecto; se omite esta ejecución.`);
    return;
  }
  try {
    await run(cli, env, client);
  } finally {
    await releaseLock(client, holder, "compra-agil");
  }
}

main().catch((error) => {
  console.error(`${LOG} Error fatal: ${safeError(error)}`);
  process.exitCode = 1;
});
