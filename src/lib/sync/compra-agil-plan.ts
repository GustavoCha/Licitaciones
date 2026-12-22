/**
 * Plan de una sincronización de Compra Ágil (sin E/S, para probarlo aislado).
 *
 * - Incremental: cambios desde el cursor (menos un solape) hasta el inicio de la ejecución.
 * - Foto de publicadas: todas las compras ágiles en estado "publicada" (~4.000, ~80 páginas).
 *   Arranca el cursor y, una vez al día, recupera lo que un listado por cambios pudiera haber
 *   omitido (la API pagina mientras los datos cambian).
 * - Carga por días (sólo manual, `--backfill`): todos los estados, día de publicación por día,
 *   porque la API corta cada consulta en 10.000 resultados.
 */
import { parseChileCompraDate } from "@/lib/chilecompra/normalizer";
import { santiagoDateKey, shiftDateKey } from "@/lib/time";

export type ListWindow = {
  by: "changed" | "published";
  from: Date;
  to: Date;
  states?: readonly string[];
};

export type CompraAgilPlan = {
  mode: "initial" | "incremental";
  windows: ListWindow[];
  /** Si la ejecución incluye una foto completa de las publicadas (actualiza `last_snapshot_at`). */
  snapshot: boolean;
  /** Nuevo valor del cursor si todo el listado se completa. */
  syncedUntil: Date;
};

/** Sin cursor o con uno más viejo que esto, conviene una foto completa antes que un incremental enorme. */
export const MAX_INCREMENTAL_GAP_HOURS = 72;
/** La foto mira publicaciones de los últimos 30 días: ninguna Compra Ágil sigue abierta tanto tiempo. */
const SNAPSHOT_LOOKBACK_DAYS = 30;
/**
 * La foto de publicadas (~80 páginas) sólo se toma si queda al menos este presupuesto después del
 * incremental; si no, queda pendiente para una ejecución más tranquila (de noche).
 */
export const SNAPSHOT_MIN_BUDGET = 100;
/** La API corta en 10.000 resultados: sobre esto la ventana se divide. */
export const SPLIT_THRESHOLD = 9_500;
/** Ventanas más cortas que esto no se dividen más (se toman tal cual). */
export const MIN_SPLIT_MS = 10 * 60_000;

const HOUR = 3_600_000;

export function snapshotWindow(now: Date): ListWindow {
  return {
    by: "published",
    from: new Date(now.getTime() - SNAPSHOT_LOOKBACK_DAYS * 24 * HOUR),
    to: now,
    states: ["publicada"],
  };
}

/** Días de publicación (hora de Chile), del más reciente al más antiguo. */
export function publicationDayWindows(days: number, now: Date): ListWindow[] {
  const today = santiagoDateKey(now);
  return Array.from({ length: days }, (_, index) => {
    const day = shiftDateKey(today, -index);
    const from = new Date(parseChileCompraDate(`${day}T00:00:00`)!);
    const end = new Date(Date.parse(parseChileCompraDate(`${shiftDateKey(day, 1)}T00:00:00`)!) - 1000);
    return { by: "published" as const, from, to: end > now ? now : end };
  });
}

export function planCompraAgilRun(input: {
  now: Date;
  cursor: Date | null;
  lastSnapshotAt: Date | null;
  overlapMinutes: number;
  snapshotHours: number;
  backfillDays?: number;
}): CompraAgilPlan {
  const { now, cursor, lastSnapshotAt } = input;
  if (input.backfillDays) {
    return { mode: "initial", windows: publicationDayWindows(input.backfillDays, now), snapshot: true, syncedUntil: now };
  }
  if (!cursor || now.getTime() - cursor.getTime() > MAX_INCREMENTAL_GAP_HOURS * HOUR) {
    return { mode: "initial", windows: [snapshotWindow(now)], snapshot: true, syncedUntil: now };
  }
  const windows: ListWindow[] = [
    { by: "changed", from: new Date(cursor.getTime() - input.overlapMinutes * 60_000), to: now },
  ];
  const snapshotDue = !lastSnapshotAt || now.getTime() - lastSnapshotAt.getTime() >= input.snapshotHours * HOUR;
  if (snapshotDue) windows.push(snapshotWindow(now));
  return { mode: "incremental", windows, snapshot: snapshotDue, syncedUntil: now };
}

/** Divide una ventana en dos mitades si el total supera el corte de la API y aún es divisible. */
export function splitWindow(window: ListWindow, totalResults: number): ListWindow[] | null {
  const span = window.to.getTime() - window.from.getTime();
  if (totalResults < SPLIT_THRESHOLD || span < MIN_SPLIT_MS) return null;
  const middle = new Date(window.from.getTime() + Math.floor(span / 2 / 1000) * 1000);
  return [
    { ...window, to: middle },
    { ...window, from: new Date(middle.getTime() + 1000) },
  ];
}

export type DetailCandidate = {
  external_code: string;
  enrichment_status: string;
  enrichment_attempts: number;
  next_enrichment_at: string | null;
  closing_at: string | null;
};

/**
 * Compras ágiles abiertas que necesitan detalle: sin productos aún (y fuera de cooldown) o con un
 * refresco vencido (el listado detectó un cambio). Primero las nunca completadas, con menos
 * intentos fallidos, y entre ellas las que cierran más tarde: son las que todavía dan tiempo para
 * cotizar (la cuota no alcanza para todas en horas punta).
 */
export function selectDetailCandidates(rows: DetailCandidate[], now: Date, limit: number): DetailCandidate[] {
  const due = (value: string | null) => !value || new Date(value).getTime() <= now.getTime();
  return rows
    .filter((row) => row.enrichment_status !== "abandoned")
    .filter((row) =>
      row.enrichment_status === "complete" ? Boolean(row.next_enrichment_at) && due(row.next_enrichment_at) : due(row.next_enrichment_at),
    )
    .sort(
      (a, b) =>
        Number(b.enrichment_status !== "complete") - Number(a.enrichment_status !== "complete") ||
        a.enrichment_attempts - b.enrichment_attempts ||
        (b.closing_at ? Date.parse(b.closing_at) : 0) - (a.closing_at ? Date.parse(a.closing_at) : 0) ||
        a.external_code.localeCompare(b.external_code),
    )
    .slice(0, Math.max(0, limit));
}
