import { ChevronDown, X } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { FacetGroup, type FacetItem } from "@/components/facets";
import { CloseSheetOnSearchChange } from "@/components/filters-sheet-client";
import { MechanismFacet } from "@/components/mechanism-tabs";
import { SuggestInput } from "@/components/suggest-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { regionOrder, regionShortName, tenderTypeShort } from "@/lib/glossary";
import { MECHANISM_PARAM, mechanismHome, mechanismOf } from "@/lib/mechanism";
import {
  VIGENCIA_VALUES,
  type FilterOption,
  type FilterOptions,
  type SearchFacets,
  type TenderFilters,
} from "@/lib/types";
import { DEFAULT_PAGE_SIZE, defaultSort, VIGENCIA_LABELS } from "@/lib/url";
import { cn } from "@/lib/utils";

/** Id del único formulario de filtros: el buscador principal se asocia con `form=`. */
export const FILTERS_FORM_ID = "filtros";
export const FILTERS_PANEL_ID = "panel-filtros";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
    </div>
  );
}

function Options({ values, placeholder }: { values: FilterOption[]; placeholder: string }) {
  return (
    <>
      <option value="">{placeholder}</option>
      {values.map((item) => (
        <option key={item.value} value={item.value}>
          {item.label}
        </option>
      ))}
    </>
  );
}

function Group({ title, open, children }: { title: string; open: boolean; children: ReactNode }) {
  return (
    <details className="group border-t border-rule" open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 text-sm font-semibold text-ink marker:hidden [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-ink-3 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 px-2 pb-4">{children}</div>
    </details>
  );
}

function regionItems(facets: SearchFacets | null, options: FilterOptions): FacetItem[] {
  const source: Array<{ value: string; count?: number }> = facets ? facets.regions : options.regions;
  return source
    .map((item) => ({ value: item.value, label: regionShortName(item.value), title: item.value, count: item.count }))
    .sort((a, b) => regionOrder(a.value) - regionOrder(b.value) || a.label.localeCompare(b.label, "es-CL"));
}

function typeItems(facets: SearchFacets | null, options: FilterOptions): FacetItem[] {
  const source: Array<{ value: string; count?: number }> = facets ? facets.tenderTypes : options.tenderTypes;
  return source.map((item) => ({
    value: item.value,
    label: item.value,
    hint: tenderTypeShort(item.value) ?? undefined,
    count: item.count,
  }));
}

/**
 * Panel de filtros (F-7): facetas con conteos (región, área, tipo) y un único formulario con el
 * resto. En escritorio es una columna; en móvil el mismo nodo se abre como panel lateral con la
 * API `popover`. Sin `popover`, el panel queda visible en el flujo normal de la página.
 */
export function FiltersPanel({
  filters,
  options,
  facets,
  now,
}: {
  filters: TenderFilters;
  options: FilterOptions;
  facets: SearchFacets | null;
  now: Date;
}) {
  const rubrics: FacetItem[] = (facets?.rubrics ?? options.rubrics).map((item) => ({
    value: item.value,
    label: item.label,
    count: item.count,
  }));
  const moreOpen = Boolean(
    filters.code || filters.category || filters.commune || filters.organization || filters.status || filters.vigencia,
  );
  const amountOpen = Boolean(
    filters.withAmount || filters.currency || filters.minAmount !== undefined || filters.maxAmount !== undefined,
  );
  const shared = { filters, now };

  return (
    <div
      id={FILTERS_PANEL_ID}
      popover="auto"
      aria-labelledby="filtros-titulo"
      className="filters-panel bg-white lg:self-start lg:bg-transparent"
    >
      <CloseSheetOnSearchChange panelId={FILTERS_PANEL_ID} searchKey={JSON.stringify(filters)} />
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-rule bg-white px-4 py-1.5 lg:static lg:border-0 lg:bg-transparent lg:px-2 lg:py-0">
        <h2 id="filtros-titulo" className="text-base font-semibold text-ink">
          Filtros
        </h2>
        <button
          type="button"
          popoverTarget={FILTERS_PANEL_ID}
          popoverTargetAction="hide"
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "lg:hidden")}
          aria-label="Cerrar filtros"
        >
          <X className="size-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 px-2 pb-2 pt-3 lg:px-0">
        <MechanismFacet filters={filters} facets={facets} now={now} />
        <FacetGroup
          id="faceta-region"
          title="Región, de norte a sur"
          param="region"
          items={regionItems(facets, options)}
          selected={filters.region}
          alsoChange={{ comuna: null }}
          limit={6}
          keepOrder
          {...shared}
        />
        <FacetGroup id="faceta-area" title="Área de negocio" param="rubro" items={rubrics} selected={filters.rubric} limit={6} {...shared} />
        {/* El tipo (LE, LP, L1…) sólo existe en licitaciones; Compra Ágil no lo tiene. */}
        {mechanismOf(filters) !== "compra_agil" && (
          <FacetGroup
            id="faceta-tipo"
            title="Tipo de licitación"
            param="tipo"
            items={typeItems(facets, options)}
            selected={filters.tenderType}
            limit={5}
            {...shared}
          />
        )}
      </div>

      <form id={FILTERS_FORM_ID} action="/" method="get" className="mt-2 px-2 pb-4 lg:px-0">
        {filters.sort !== defaultSort(filters) && <input type="hidden" name="orden" value={filters.sort} />}
        {filters.pageSize !== DEFAULT_PAGE_SIZE && <input type="hidden" name="porPagina" value={filters.pageSize} />}
        {filters.seenAfter && <input type="hidden" name="desde" value={filters.seenAfter} />}
        {/* Las facetas se eligen con enlaces; el formulario las conserva al aplicar el resto. */}
        {filters.region && <input type="hidden" name="region" value={filters.region} />}
        {filters.rubric && <input type="hidden" name="rubro" value={filters.rubric} />}
        {filters.tenderType && <input type="hidden" name="tipo" value={filters.tenderType} />}
        {MECHANISM_PARAM[mechanismOf(filters)] && <input type="hidden" name="mecanismo" value={MECHANISM_PARAM[mechanismOf(filters)]!} />}

        <Group title="Más filtros" open={moreOpen}>
          <Field label="Vigencia" htmlFor="f-vigencia">
            <Select id="f-vigencia" name="vigencia" defaultValue={filters.vigencia ?? ""}>
              <option value="">Todas</option>
              {VIGENCIA_VALUES.map((value) => (
                <option key={value} value={value}>
                  {VIGENCIA_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Organismo público" htmlFor="f-organismo">
            <SuggestInput
              id="f-organismo"
              name="organismo"
              kind="organismo"
              defaultValue={filters.organization}
              placeholder="Escribe parte del nombre"
              describedBy="f-organismo-ayuda"
            />
          </Field>
          <p id="f-organismo-ayuda" className="text-xs leading-5 text-ink-2">
            Elige una sugerencia: el organismo y la comuna se filtran por nombre exacto.
          </p>
          <Field label="Comuna" htmlFor="f-comuna">
            <SuggestInput
              id="f-comuna"
              name="comuna"
              kind="comuna"
              regionField="region"
              defaultValue={filters.commune}
              placeholder={filters.region ? `Comunas de ${regionShortName(filters.region)}` : "Todas las comunas"}
            />
          </Field>
          <Field label="Categoría UNSPSC" htmlFor="f-categoria">
            <SuggestInput id="f-categoria" name="categoria" kind="categoria" defaultValue={filters.category} placeholder="Producto o código" />
          </Field>
          <Field label="Código en Mercado Público" htmlFor="f-codigo">
            <Input id="f-codigo" name="codigo" defaultValue={filters.code} placeholder="Ej. 1234-5-LE26 o 2676-1008-COT26" maxLength={40} autoComplete="off" />
          </Field>
          <Field label="Estado" htmlFor="f-estado">
            <Select id="f-estado" name="estado" defaultValue={filters.status ?? ""}>
              <Options values={options.statuses} placeholder="Todos los estados" />
            </Select>
          </Field>
        </Group>

        <Group title="Monto" open={amountOpen}>
          <Field label="Moneda" htmlFor="f-moneda">
            <Select id="f-moneda" name="moneda" defaultValue={filters.currency ?? ""} aria-describedby="f-moneda-ayuda">
              <Options values={options.currencies} placeholder="Todas" />
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Monto mínimo" htmlFor="f-monto-min">
              <Input id="f-monto-min" name="montoMin" type="number" inputMode="numeric" min="0" step="any" defaultValue={filters.minAmount} placeholder="0" />
            </Field>
            <Field label="Monto máximo" htmlFor="f-monto-max">
              <Input id="f-monto-max" name="montoMax" type="number" inputMode="numeric" min="0" step="any" defaultValue={filters.maxAmount} placeholder="Sin tope" />
            </Field>
          </div>
          <p id="f-moneda-ayuda" className="text-xs leading-5 text-ink-2">
            El rango se aplica en la moneda elegida (pesos si no eliges otra). No se convierten monedas.
          </p>
          <label htmlFor="f-con-monto" className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-ink lg:min-h-8">
            <input
              id="f-con-monto"
              type="checkbox"
              name="conMonto"
              value="1"
              defaultChecked={Boolean(filters.withAmount)}
              className="size-4 rounded border-rule accent-stamp"
            />
            Sólo con monto informado
          </label>
        </Group>

        <Group title="Fechas" open={Boolean(filters.closingFrom || filters.closingTo)}>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Publicada desde" htmlFor="f-pub-desde">
              <Input id="f-pub-desde" name="publicacionDesde" type="date" min={filters.publishedFrom} max={filters.publishedTo} defaultValue={filters.publishedFrom} />
            </Field>
            <Field label="Publicada hasta" htmlFor="f-pub-hasta">
              <Input id="f-pub-hasta" name="publicacionHasta" type="date" min={filters.publishedFrom} max={filters.publishedTo} defaultValue={filters.publishedTo} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cierre desde" htmlFor="f-cierre-desde">
              <Input id="f-cierre-desde" name="cierreDesde" type="date" defaultValue={filters.closingFrom} />
            </Field>
            <Field label="Cierre hasta" htmlFor="f-cierre-hasta">
              <Input id="f-cierre-hasta" name="cierreHasta" type="date" defaultValue={filters.closingTo} />
            </Field>
          </div>
          <p className="text-xs leading-5 text-ink-2">Fechas en hora de Chile. La publicación se limita a los últimos 7 días.</p>
        </Group>

        <div className="flex gap-2 border-t border-rule px-2 pt-4">
          <Button type="submit" variant="dark" className="flex-1">
            Aplicar filtros
          </Button>
          <Link href={mechanismHome(filters) as Route} className={cn(buttonVariants({ variant: "outline" }))}>
            Limpiar todo
          </Link>
        </div>
      </form>
    </div>
  );
}
