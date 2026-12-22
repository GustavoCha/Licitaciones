import { Check } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { ExpandableList } from "@/components/expandable-list";
import type { TenderFilters } from "@/lib/types";
import { hrefWith, type FilterParam, type ParamChanges } from "@/lib/url";
import { cn } from "@/lib/utils";

export type FacetItem = {
  value: string;
  label: string;
  /** Sin conteo (facetas no disponibles) se muestra la opción sin barra. */
  count?: number;
  /** Nombre completo cuando `label` es una abreviación. */
  title?: string;
  /** Aclaración breve en tono secundario (p. ej. el tramo de un tipo de licitación). */
  hint?: string;
};

type Props = {
  id: string;
  title: string;
  param: FilterParam;
  items: FacetItem[];
  selected?: string;
  filters: TenderFilters;
  now: Date;
  /** Cuántas opciones mostrar antes de "Ver más": las de más resultados, en el orden de la lista. */
  limit?: number;
  /** Cambios adicionales al elegir una opción (p. ej. quitar la comuna al cambiar de región). */
  alsoChange?: ParamChanges;
  /** Conserva el orden recibido (regiones de norte a sur) en vez de ordenar por conteo. */
  keepOrder?: boolean;
};

const COUNT = new Intl.NumberFormat("es-CL");

export function FacetLink({
  item,
  active,
  max,
  href,
  removable = true,
}: {
  item: FacetItem;
  active: boolean;
  max: number;
  href: string;
  /** Con `false` la opción elegida no se quita al tocarla (opciones excluyentes, como el mecanismo). */
  removable?: boolean;
}) {
  const width = item.count !== undefined && max > 0 ? Math.max(item.count ? 2 : 0, (item.count / max) * 100) : 0;
  return (
    <Link
      href={href as Route}
      aria-current={active ? "true" : undefined}
      title={item.title}
      className={cn(
        "group grid min-h-11 grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-1 rounded-md px-2 py-1 lg:min-h-9",
        active ? "bg-stamp-tint" : "hover:bg-paper",
      )}
    >
      <span className={cn("flex min-w-0 items-center gap-1.5 text-sm", active ? "font-semibold text-stamp-strong" : "text-ink")}>
        {active && <Check className="size-3.5 shrink-0" aria-hidden="true" />}
        <span className="truncate">
          {item.label}
          {item.hint && <span className="ml-1.5 font-normal text-ink-2">{item.hint}</span>}
        </span>
        {active && <span className="sr-only">{removable ? " (seleccionado; quitar filtro)" : " (seleccionado)"}</span>}
      </span>
      {item.count !== undefined && <span className="num text-xs text-ink-2">{COUNT.format(item.count)}</span>}
      {item.count !== undefined && (
        <span className="col-span-2 block h-[3px] rounded-full bg-rule-soft" aria-hidden="true">
          <span
            className={cn("block h-full rounded-full", active ? "bg-stamp" : "bg-ink-3/70 group-hover:bg-ink-3")}
            style={{ width: `${width}%` }}
          />
        </span>
      )}
    </Link>
  );
}

/**
 * Faceta con conteos (región, área, tipo). Cada opción es un enlace que agrega o quita el filtro
 * sin perder los demás; el conteo es de la búsqueda actual sin el filtro de esta faceta.
 */
export function FacetGroup({ id, title, param, items, selected, filters, now, limit = 8, alsoChange = {}, keepOrder = false }: Props) {
  const list = [...items];
  if (selected && !list.some((item) => item.value === selected)) list.unshift({ value: selected, label: selected, count: 0 });
  const byCount = [...list].sort((a, b) => (b.count ?? 0) - (a.count ?? 0) || a.label.localeCompare(b.label, "es-CL"));
  const ordered = keepOrder ? list : byCount;
  const max = Math.max(0, ...ordered.map((item) => item.count ?? 0));
  // Plegada muestra las `limit` opciones con más resultados (y siempre la elegida), en el orden de la lista.
  const primary = new Set(byCount.slice(0, limit).map((item) => item.value));
  if (selected) primary.add(selected);
  const href = (item: FacetItem) =>
    hrefWith(filters, item.value === selected ? { [param]: null, ...alsoChange } : { [param]: item.value, ...alsoChange }, now);

  return (
    <section aria-labelledby={id} className="border-t border-rule pt-4 first:border-t-0 first:pt-0">
      <h3 id={id} className="px-2 text-sm font-semibold text-ink">
        {title}
      </h3>
      {ordered.length ? (
        <ExpandableList
          className="mt-2 space-y-0.5"
          entries={ordered.map((item) => ({
            key: item.value,
            extra: !primary.has(item.value),
            node: <FacetLink item={item} active={item.value === selected} max={max} href={href(item)} />,
          }))}
        />
      ) : (
        <p className="mt-2 px-2 text-sm text-ink-2">Sin opciones para esta búsqueda.</p>
      )}
    </section>
  );
}
