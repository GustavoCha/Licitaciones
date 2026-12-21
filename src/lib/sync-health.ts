import type { SyncStatus } from "@/lib/types";

export const SYNC_WARNING_AFTER_HOURS = 12;
/** Umbral por defecto de "datos con retraso" para un sync horario (S-3). */
export const DEFAULT_STALE_AFTER_HOURS = 2;

export function shouldShowSyncWarning(
  sync: Pick<SyncStatus, "status" | "lastSuccessfulAt">,
  now = new Date(),
): boolean {
  if (sync.status !== "failed") return false;
  if (!sync.lastSuccessfulAt) return true;
  const lastSuccessfulAt = new Date(sync.lastSuccessfulAt).getTime();
  if (Number.isNaN(lastSuccessfulAt)) return true;
  return now.getTime() - lastSuccessfulAt >= SYNC_WARNING_AFTER_HOURS * 3_600_000;
}

/**
 * Estado de salud de los datos:
 * - `ok`: la última ejecución terminó con éxito y los datos están frescos.
 * - `partial`: la última ejecución fue parcial (p. ej. cuota o 429) y los datos están frescos.
 * - `failed`: la última ejecución falló, pero aún hay datos útiles frescos.
 * - `stale`: la última actualización útil supera el umbral (o una ejecución quedó colgada).
 * - `never`: nunca hubo una ejecución útil.
 */
export type SyncHealthState = "ok" | "partial" | "failed" | "stale" | "never";

export type SyncHealth = {
  state: SyncHealthState;
  lastStatus: SyncStatus["status"];
  ageMinutes: number | null;
  staleAfterMinutes: number;
};

export function assessSyncHealth(
  sync: Pick<SyncStatus, "status" | "lastSuccessfulAt" | "lastAttemptAt">,
  now = new Date(),
  staleAfterHours = DEFAULT_STALE_AFTER_HOURS,
): SyncHealth {
  const staleAfterMinutes = Math.round(staleAfterHours * 60);
  const last = sync.lastSuccessfulAt ? new Date(sync.lastSuccessfulAt).getTime() : Number.NaN;
  const ageMinutes = Number.isNaN(last) ? null : Math.max(0, Math.round((now.getTime() - last) / 60_000));
  const base = { lastStatus: sync.status, ageMinutes, staleAfterMinutes };
  if (ageMinutes === null) return { ...base, state: "never" };
  if (ageMinutes > staleAfterMinutes) return { ...base, state: "stale" };
  if (sync.status === "failed") return { ...base, state: "failed" };
  if (sync.status === "partial") return { ...base, state: "partial" };
  return { ...base, state: "ok" };
}

/** HTTP del health check: 503 sólo cuando los datos públicos ya no son confiables. */
export function healthHttpStatus(state: SyncHealthState): 200 | 503 {
  return state === "stale" || state === "never" ? 503 : 200;
}
