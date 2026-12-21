import type { Route } from "next";
import Link from "next/link";

import { PAGE_SIZE_VALUES, type TenderFilters, type ViewValue } from "@/lib/types";
import { hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

const SEGMENT =
  "inline-flex min-h-11 min-w-11 items-center justify-center px-3 text-sm font-medium focus-visible:relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8";

function Segmented({ label, items }: { label: string; items: Array<{ key: string; text: string; href: string; active: boolean }> }) {
  return (
    <div role="group" aria-label={label} className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white">
      {items.map((item, index) => (
        <Link
          key={item.key}
          href={item.href as Route}
          aria-current={item.active ? "true" : undefined}
          className={cn(
            SEGMENT,
            index > 0 && "border-l border-slate-300",
            item.active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50",
          )}
        >
          {item.text}
        </Link>
      ))}
    </div>
  );
}

/** Vista (tarjetas o tabla, UX-6) y cantidad por página (UX-8). Ambos conservan los filtros. */
export function ViewControls({ filters, view }: { filters: TenderFilters; view: ViewValue }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Vista de resultados"
        items={[
          { key: "tarjetas", text: "Tarjetas", href: hrefWith(filters, { pagina: filters.page }, { view: "tarjetas" }), active: view === "tarjetas" },
          { key: "tabla", text: "Tabla", href: hrefWith(filters, { pagina: filters.page }, { view: "tabla" }), active: view === "tabla" },
        ]}
      />
      <Segmented
        label="Resultados por página"
        items={PAGE_SIZE_VALUES.map((size) => ({
          key: String(size),
          text: `${size}`,
          href: hrefWith(filters, { porPagina: size === 25 ? null : size }, { view }),
          active: filters.pageSize === size,
        }))}
      />
      <span className="sr-only">por página</span>
    </div>
  );
}
