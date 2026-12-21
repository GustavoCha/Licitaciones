import type { Route } from "next";
import Link from "next/link";

import { publicDateWindow, santiagoDateKey } from "@/lib/time";
import type { TenderFilters } from "@/lib/types";
import { hrefWith, VIGENCIA_LABELS, type ParamChanges } from "@/lib/url";
import { cn } from "@/lib/utils";

/**
 * Atajos de un clic (UX-3) sobre la búsqueda actual. Cada atajo se activa o desactiva sin perder
 * el resto de los filtros; el estado activo se anuncia con `aria-current`.
 */
export function Shortcuts({ filters, view, now = new Date() }: { filters: TenderFilters; view: string; now?: Date }) {
  const today = santiagoDateKey(now);
  const window = publicDateWindow(now);
  const publishedToday = filters.publishedFrom === today && filters.publishedTo === window.to;
  const items: Array<{ key: string; label: string; active: boolean; changes: ParamChanges }> = [
    ...(["abiertas", "cierran-hoy", "cierran-48h"] as const).map((value) => ({
      key: value,
      label: VIGENCIA_LABELS[value],
      active: filters.vigencia === value,
      changes: { vigencia: filters.vigencia === value ? null : value },
    })),
    {
      key: "hoy",
      label: "Publicadas hoy",
      active: publishedToday,
      changes: publishedToday ? { publicacionDesde: null, publicacionHasta: null } : { publicacionDesde: today, publicacionHasta: null },
    },
    {
      key: "monto",
      label: "Con monto informado",
      active: Boolean(filters.withAmount),
      changes: { conMonto: filters.withAmount ? null : "1" },
    },
  ];
  return (
    <nav aria-label="Atajos de búsqueda" className="mt-3">
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={hrefWith(filters, item.changes, { view }, now) as Route}
              aria-current={item.active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center rounded-full border px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8",
                item.active
                  ? "border-teal-700 bg-teal-700 text-white hover:bg-teal-800"
                  : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50",
              )}
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
