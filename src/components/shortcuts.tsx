import { Check } from "lucide-react";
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
export function Shortcuts({ filters, now = new Date() }: { filters: TenderFilters; now?: Date }) {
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
    <nav aria-label="Atajos de búsqueda" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0">
      <ul className="flex w-max gap-1.5 sm:w-auto sm:flex-wrap">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={hrefWith(filters, item.changes, now) as Route}
              aria-current={item.active ? "true" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-sm font-medium lg:min-h-9",
                item.active
                  ? "border-stamp bg-stamp-tint text-stamp-strong"
                  : "border-rule bg-white text-ink hover:border-ink-3",
              )}
            >
              {item.active && <Check className="size-3.5" aria-hidden="true" />}
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
