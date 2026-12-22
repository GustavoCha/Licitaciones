import { ArrowDownUp, Check } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { Dropdown } from "@/components/dropdown";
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
export function SortMenu({ filters }: { filters: TenderFilters }) {
  const options = (Object.keys(SORT_LABELS) as SortValue[]).filter((value) => value !== "relevance" || filters.q);
  return (
    <Dropdown className="group relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-rule bg-white px-3 text-sm text-ink marker:hidden hover:border-ink-3 lg:min-h-9 [&::-webkit-details-marker]:hidden">
        <ArrowDownUp className="size-4 text-ink-3" aria-hidden="true" />
        <span>
          <span className="sr-only">Orden: </span>
          {SORT_LABELS[filters.sort]}
        </span>
      </summary>
      <ul className="absolute right-0 z-20 mt-1 w-56 rounded-md border border-rule bg-white py-1" aria-label="Ordenar resultados">
        {options.map((value) => (
          <li key={value}>
            <Link
              href={hrefWith(filters, { orden: value === defaultSort(filters) ? null : value }) as Route}
              aria-current={filters.sort === value ? "true" : undefined}
              className={cn(
                "flex min-h-11 items-center justify-between gap-2 px-3 text-sm text-ink hover:bg-paper lg:min-h-9",
                filters.sort === value && "font-semibold",
              )}
            >
              {SORT_LABELS[value]}
              {filters.sort === value && <Check className="size-4 text-stamp" aria-hidden="true" />}
            </Link>
          </li>
        ))}
      </ul>
    </Dropdown>
  );
}
