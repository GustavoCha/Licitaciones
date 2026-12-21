import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { TenderFilters } from "@/lib/types";
import { hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

const COUNT = new Intl.NumberFormat("es-CL");

/** Páginas visibles: primera, última y vecinas de la actual, con saltos marcados como `null`. */
export function pageWindow(page: number, pages: number): Array<number | null> {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((value) => value >= 1 && value <= pages));
  const sorted = [...wanted].sort((a, b) => a - b);
  const result: Array<number | null> = [];
  for (const value of sorted) {
    const previous = result[result.length - 1];
    if (typeof previous === "number" && value - previous > 1) result.push(value - previous === 2 ? value - 1 : null);
    result.push(value);
  }
  return result;
}

export function Pagination({
  filters,
  total,
  view,
}: {
  filters: TenderFilters;
  total: number;
  view?: string;
}) {
  const { page, pageSize } = filters;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const start = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const link = (target: number) => hrefWith(filters, { pagina: target }, { view }) as Route;
  const pill = cn(buttonVariants({ variant: "outline", size: "sm" }), "min-w-11 px-3");

  return (
    <nav className="mt-5 flex flex-wrap items-center justify-between gap-3" aria-label="Paginación de resultados">
      <p className="num text-sm text-slate-600">
        {total === 0 ? "Sin resultados" : `Mostrando ${COUNT.format(start)}–${COUNT.format(end)} de ${COUNT.format(total)}`}
      </p>
      {pages > 1 && (
        <ul className="flex flex-wrap items-center gap-1.5">
          {page > 1 && (
            <li>
              <Link href={link(page - 1)} className={pill} rel="prev">
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Anterior</span>
              </Link>
            </li>
          )}
          {pageWindow(page, pages).map((value, index) =>
            value === null ? (
              <li key={`gap-${index}`} className="px-1 text-sm text-slate-500" aria-hidden="true">
                …
              </li>
            ) : (
              <li key={value}>
                <Link
                  href={link(value)}
                  className={cn(pill, value === page && "border-slate-950 bg-slate-950 text-white hover:bg-slate-800")}
                  aria-current={value === page ? "page" : undefined}
                  aria-label={`Página ${value}`}
                >
                  {value}
                </Link>
              </li>
            ),
          )}
          {page < pages && (
            <li>
              <Link href={link(page + 1)} className={pill} rel="next">
                <span className="sr-only sm:not-sr-only">Siguiente</span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </li>
          )}
        </ul>
      )}
    </nav>
  );
}
