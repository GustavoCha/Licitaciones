import { Download, Link2, Rss } from "lucide-react";

import { CopyLinkButton, LastVisitLink, RecentSearches } from "@/components/search-tools-client";
import { EXPORT_MAX_ROWS } from "@/lib/export/csv";
import type { TenderFilters } from "@/lib/types";
import { filtersToParams } from "@/lib/url";

const ITEM =
  "flex min-h-11 w-full items-center gap-2 rounded px-3 text-left text-sm text-slate-800 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600";

/** Guardar y compartir la búsqueda (G-4, G-6): enlace, CSV y feed, sin cuentas. */
export function SearchTools({ filters, total }: { filters: TenderFilters; total: number }) {
  const params = filtersToParams({ ...filters, page: 1 });
  params.delete("porPagina");
  const query = params.toString();
  const suffix = query ? `?${query}` : "";
  return (
    <details className="relative">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8 [&::-webkit-details-marker]:hidden">
        <Link2 className="size-4" aria-hidden="true" />
        Guardar o compartir
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-72 rounded-lg border border-slate-200 bg-white p-1">
        <CopyLinkButton className={ITEM} />
        <a className={ITEM} href={`/api/exportar${suffix}`} download>
          <Download className="size-4" aria-hidden="true" />
          <span>
            Descargar CSV
            <span className="block text-xs text-slate-600">
              {total > EXPORT_MAX_ROWS ? `Primeras ${EXPORT_MAX_ROWS.toLocaleString("es-CL")} de ${total.toLocaleString("es-CL")}` : "Abre en Excel o Google Sheets"}
            </span>
          </span>
        </a>
        <a className={ITEM} href={`/feed.xml${suffix}`}>
          <Rss className="size-4" aria-hidden="true" />
          <span>
            Seguir con un lector de feeds
            <span className="block text-xs text-slate-600">Atom: avisa de nuevas licitaciones</span>
          </span>
        </a>
      </div>
    </details>
  );
}

export { LastVisitLink, RecentSearches };
