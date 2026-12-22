import type { Route } from "next";
import Link from "next/link";

import { FacetLink } from "@/components/facets";
import { MECHANISM_COPY, MECHANISM_PARAM, mechanismOf } from "@/lib/mechanism";
import type { MechanismValue, SearchFacets, TenderFilters } from "@/lib/types";
import { hrefWith } from "@/lib/url";
import { cn } from "@/lib/utils";

const COUNT = new Intl.NumberFormat("es-CL");
const ORDER: MechanismValue[] = ["licitacion", "compra_agil", "todas"];

const HINTS: Record<MechanismValue, string> = {
  licitacion: "Con bases y etapas formales",
  compra_agil: "Cotizaciones de menor monto que cierran en pocos días",
  todas: "Ambos mecanismos en una sola lista",
};

type MechanismOption = { value: MechanismValue; label: string; hint: string; count: number | null; href: string; active: boolean };

/**
 * Opciones de mecanismo (el filtro principal): enlaces que conservan búsqueda y filtros, salvo el
 * tipo de licitación, que no aplica a Compra Ágil. Cada conteo usa los demás filtros, así se ve
 * cuánto hay del otro lado antes de cambiar.
 */
function mechanismOptions(filters: TenderFilters, facets: SearchFacets | null, now: Date): MechanismOption[] {
  const current = mechanismOf(filters);
  const counts = new Map((facets?.mechanisms ?? []).map((item) => [item.value, item.count]));
  return ORDER.map((value) => ({
    value,
    label: MECHANISM_COPY[value].tab,
    hint: HINTS[value],
    count: !facets
      ? null
      : value === "todas"
        ? (counts.get("todas") ?? (counts.get("licitacion") ?? 0) + (counts.get("compra_agil") ?? 0))
        : (counts.get(value) ?? 0),
    href: hrefWith(filters, { mecanismo: MECHANISM_PARAM[value], ...(value === "compra_agil" ? { tipo: null } : {}) }, now),
    active: value === current,
  }));
}

/**
 * Selector principal de la portada: tres partes iguales a todo el ancho, sobre el título. Es la
 * primera decisión de la página, así que ocupa una franja propia y no compite con los atajos.
 */
export function MechanismSwitch({ filters, facets, now }: { filters: TenderFilters; facets: SearchFacets | null; now: Date }) {
  return (
    <nav aria-label="Tipo de compra">
      <ul className="grid grid-cols-3 overflow-hidden rounded-lg border border-ink/25 bg-white">
        {mechanismOptions(filters, facets, now).map((option) => (
          <li key={option.value} className="border-l border-ink/15 first:border-l-0">
            <Link
              href={option.href as Route}
              aria-current={option.active ? "page" : undefined}
              className={cn(
                "flex h-full min-h-14 flex-col justify-center px-3 py-2 sm:px-5 sm:py-3",
                option.active ? "bg-ink text-white" : "text-ink hover:bg-paper",
              )}
            >
              <span className="flex flex-col gap-x-2.5 sm:flex-row sm:items-baseline">
                <span className="text-[15px] font-bold leading-5 sm:text-[17px]">{option.label}</span>
                {option.count !== null && (
                  <span className={cn("num text-sm font-medium", option.active ? "text-white/75" : "text-ink-2")}>
                    {COUNT.format(option.count)}
                  </span>
                )}
              </span>
              <span className={cn("mt-0.5 hidden text-[13px] leading-4 lg:block", option.active ? "text-white/75" : "text-ink-2")}>
                {option.hint}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** El mismo filtro como primera faceta del panel (escritorio y hoja de filtros en móvil). */
export function MechanismFacet({ filters, facets, now }: { filters: TenderFilters; facets: SearchFacets | null; now: Date }) {
  const options = mechanismOptions(filters, facets, now);
  const max = Math.max(0, ...options.map((option) => option.count ?? 0));
  return (
    <section aria-labelledby="faceta-mecanismo" className="border-t border-rule pt-4 first:border-t-0 first:pt-0">
      <h3 id="faceta-mecanismo" className="px-2 text-sm font-semibold text-ink">
        Tipo de compra
      </h3>
      <ul className="mt-2 space-y-0.5">
        {options.map((option) => (
          <li key={option.value}>
            <FacetLink
              item={{ value: option.value, label: option.label, count: option.count ?? undefined, title: option.hint }}
              active={option.active}
              max={max}
              href={option.href}
              removable={false}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
