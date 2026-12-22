import type { Route } from "next";
import Link from "next/link";

import { PAGE_SIZE_VALUES, type TenderFilters } from "@/lib/types";
import { DEFAULT_PAGE_SIZE, hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

/** Cantidad de resultados por página (UX-8); conserva los filtros y vuelve a la página 1. */
export function PageSizeControl({ filters }: { filters: TenderFilters }) {
  return (
    <div role="group" aria-label="Resultados por página" className="inline-flex overflow-hidden rounded-md border border-rule bg-white">
      {PAGE_SIZE_VALUES.map((size, index) => {
        const active = filters.pageSize === size;
        return (
          <Link
            key={size}
            href={hrefWith(filters, { porPagina: size === DEFAULT_PAGE_SIZE ? null : size }) as Route}
            aria-current={active ? "true" : undefined}
            className={cn(
              "num inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm font-medium focus-visible:relative lg:min-h-9",
              index > 0 && "border-l border-rule",
              active ? "bg-ink text-white" : "text-ink-2 hover:bg-paper hover:text-ink",
            )}
          >
            {size}
            <span className="sr-only"> por página</span>
          </Link>
        );
      })}
    </div>
  );
}
