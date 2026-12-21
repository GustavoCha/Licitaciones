import { ArrowDownUp, Check } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import type { SortValue, TenderFilters } from "@/lib/types";
import { defaultSort, hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

export const SORT_LABELS: Record<SortValue, string> = {
  relevance: "Más relevantes",
  recent: "Más recientes",
  closing: "Próximas a cerrar",
  amount_desc: "Mayor monto",
  amount_asc: "Menor monto",
};

/** Orden junto a los resultados (UX-2), con enlaces que conservan todos los filtros. */
export function SortMenu({ filters, view }: { filters: TenderFilters; view?: string }) {
  const options = (Object.keys(SORT_LABELS) as SortValue[]).filter((value) => value !== "relevance" || filters.q);
  return (
    <details className="group relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 marker:hidden hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-9 [&::-webkit-details-marker]:hidden">
        <ArrowDownUp className="size-4 text-slate-500" aria-hidden="true" />
        <span>
          <span className="sr-only">Orden: </span>
          {SORT_LABELS[filters.sort]}
        </span>
      </summary>
      <ul className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-slate-200 bg-white py-1" aria-label="Ordenar resultados">
        {options.map((value) => (
          <li key={value}>
            <Link
              href={hrefWith(filters, { orden: value === defaultSort(filters) ? null : value }, { view }) as Route}
              aria-current={filters.sort === value ? "true" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-between gap-2 px-3 text-sm text-slate-800 hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none lg:min-h-9",
                filters.sort === value && "font-semibold text-slate-950",
              )}
            >
              {SORT_LABELS[value]}
              {filters.sort === value && <Check className="size-4 text-teal-700" aria-hidden="true" />}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
