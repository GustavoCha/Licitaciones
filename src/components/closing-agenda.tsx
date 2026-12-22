import type { Route } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";

import { CollapsibleAgenda } from "@/components/collapsible-agenda";
import { plural } from "@/lib/glossary";
import { describeDateKey, santiagoDateKey, shiftDateKey } from "@/lib/time";
import type { ClosingDay, TenderFilters } from "@/lib/types";
import { hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

/** Alto máximo de una barra (px) dentro de su columna: bajo, para que el listado se vea sin bajar. */
const BAR_MAX = 44;

type Props = {
  days: ClosingDay[];
  later: number;
  filters: TenderFilters;
  now: Date;
  /** La persona ocultó la agenda (cookie de preferencia). */
  collapsed?: boolean;
  /** Sustantivo del tipo de compra elegido, para las etiquetas accesibles ("3 compras ágiles cierran"). */
  noun?: { one: string; many: string };
};

const DEFAULT_NOUN = { one: "licitación", many: "licitaciones" };

/**
 * Agenda de cierres: cuántas licitaciones de la búsqueda actual cierran cada uno de los próximos
 * 14 días (hora de Chile). Cada día es un enlace que filtra por esa fecha de cierre; los conteos
 * vienen de `search_facets` sin el filtro de cierre, así que la agenda completa sigue visible.
 * Se puede ocultar; oculta deja un resumen de hoy y mañana.
 */
export function ClosingAgenda({ days, later, filters, now, collapsed = false, noun = DEFAULT_NOUN }: Props) {
  const closes = (count: number) => plural(count, `${noun.one} cierra`, `${noun.many} cierran`);
  const today = santiagoDateKey(now);
  const tomorrow = shiftDateKey(today, 1);
  const laterFrom = shiftDateKey(today, 14);
  const max = Math.max(1, ...days.map((day) => day.count));
  const selectedDay = filters.closingFrom && filters.closingFrom === filters.closingTo ? filters.closingFrom : null;
  const laterSelected = filters.closingFrom === laterFrom && !filters.closingTo;
  const anySelected = Boolean(filters.closingFrom || filters.closingTo);
  const laterInfo = describeDateKey(laterFrom);
  const [todayCount = 0, tomorrowCount = 0] = days.map((day) => day.count);
  const summary = selectedDay
    ? `Filtrando por el ${describeDateKey(selectedDay).long}.`
    : laterSelected
      ? `Filtrando desde el ${laterInfo.long}.`
      : anySelected
        ? "Filtrando por fecha de cierre."
        : `Hoy ${todayCount === 1 ? "cierra" : "cierran"} ${todayCount} y mañana ${tomorrowCount}.`;

  return (
    <CollapsibleAgenda
      initialCollapsed={collapsed}
      note={
        anySelected ? null : (
          <p>
            <span className="sm:hidden">Toca un día para ver sólo esas.</span>
            <span className="hidden sm:inline">Cuántas cierran cada día, en hora de Chile. Elige un día para ver sólo esas.</span>
          </p>
        )
      }
      collapsedNote={<p className="num">{summary}</p>}
      action={
        anySelected ? (
          <Link
            href={hrefWith(filters, { cierreDesde: null, cierreHasta: null }, now) as Route}
            className="inline-flex min-h-11 items-center px-1 text-sm font-semibold text-stamp underline-offset-4 hover:underline lg:min-h-8"
          >
            Ver todas las fechas de cierre
          </Link>
        ) : null
      }
    >
      <ol className="mt-3 grid auto-cols-[minmax(3.75rem,1fr)] grid-flow-col overflow-x-auto border-b border-ink/70 [scrollbar-width:thin]">
        {days.map((day, index) => {
          const info = describeDateKey(day.date);
          const selected = selectedDay === day.date;
          const label = day.date === today ? "Hoy" : day.date === tomorrow ? "Mañana" : info.weekday;
          const showMonth = index === 0 || info.day === 1;
          const height = day.count ? Math.max(3, Math.round((day.count / max) * BAR_MAX)) : 0;
          const href = selected
            ? hrefWith(filters, { cierreDesde: null, cierreHasta: null }, now)
            : hrefWith(filters, { cierreDesde: day.date, cierreHasta: day.date }, now);
          return (
            <li key={day.date} className="min-w-0">
              <Link
                href={href as Route}
                aria-current={selected ? "date" : undefined}
                aria-label={`${day.date === today ? "Hoy, " : ""}${info.long}: ${closes(day.count)}${selected ? " (quitar este filtro)" : ""}`}
                className={cn(
                  "group flex h-full flex-col items-center px-1 pt-2 text-center hover:bg-paper",
                  info.weekend && "bg-paper/60",
                  selected && "bg-stamp-tint hover:bg-stamp-tint",
                )}
              >
                <span className={cn("text-xs", day.date === today ? "font-semibold text-ink" : "text-ink-2")}>{label}</span>
                <span
                  className={cn(
                    "cond num mt-0.5 text-[28px] font-extrabold leading-none tracking-[-0.01em]",
                    selected ? "text-stamp-strong" : day.count ? "text-ink" : "text-ink-3",
                  )}
                >
                  {info.day}
                </span>
                <span className="mt-0.5 h-4 text-[11px] leading-4 text-ink-3">{showMonth ? info.month : ""}</span>
                <span className="mt-1 flex h-[64px] w-full flex-col items-center justify-end">
                  <span className={cn("num text-xs font-semibold", day.count ? "text-ink" : "text-ink-3")}>{day.count}</span>
                  <span
                    className={cn(
                      "agenda-bar mt-1 block w-full max-w-6 rounded-t-[4px]",
                      selected ? "bg-stamp" : "bg-ink-3 group-hover:bg-ink",
                    )}
                    style={{ height, "--i": index } as CSSProperties}
                    aria-hidden="true"
                  />
                </span>
              </Link>
            </li>
          );
        })}
        <li className="min-w-0 border-l border-rule">
          <Link
            href={
              (laterSelected
                ? hrefWith(filters, { cierreDesde: null, cierreHasta: null }, now)
                : hrefWith(filters, { cierreDesde: laterFrom, cierreHasta: null }, now)) as Route
            }
            aria-current={laterSelected ? "date" : undefined}
            aria-label={`Desde el ${laterInfo.long}: ${closes(later)} más adelante${laterSelected ? " (quitar este filtro)" : ""}`}
            className={cn("flex h-full flex-col items-center px-2 pt-2 text-center hover:bg-paper", laterSelected && "bg-stamp-tint hover:bg-stamp-tint")}
          >
            <span className="text-xs text-ink-2">Después</span>
            <span className="cond mt-0.5 text-[28px] font-extrabold leading-none text-ink-3" aria-hidden="true">
              +
            </span>
            <span className="mt-0.5 h-4 text-[11px] leading-4 text-ink-3">
              {laterInfo.day} {laterInfo.month}
            </span>
            <span className="mt-1 flex h-[64px] w-full flex-col items-center justify-end pb-1">
              <span className={cn("num text-xs font-semibold", later ? "text-ink" : "text-ink-3")}>{later}</span>
            </span>
          </Link>
        </li>
      </ol>
    </CollapsibleAgenda>
  );
}
