import { ChevronDown, X } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { SuggestInput } from "@/components/suggest-input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { sortRegions, tenderTypeShort } from "@/lib/glossary";
import { VIGENCIA_VALUES, type FilterOption, type FilterOptions, type TenderFilters, type ViewValue } from "@/lib/types";
import { DEFAULT_PAGE_SIZE, defaultSort, VIGENCIA_LABELS } from "@/lib/url";
import { cn } from "@/lib/utils";

/** Id del único formulario de filtros: el buscador principal se asocia con `form=`. */
export const FILTERS_FORM_ID = "filtros";
export const FILTERS_PANEL_ID = "panel-filtros";

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-700">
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
    <details className="group border-t border-slate-200" open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded text-sm font-semibold text-slate-950 marker:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown className="size-4 text-slate-500 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 pb-4">{children}</div>
    </details>
  );
}

/**
 * Panel de filtros con un solo formulario (F-7). En escritorio es una columna fija; en móvil el
 * mismo nodo se muestra como panel emergente con la API `popover` (sin JavaScript propio). Si el
 * navegador no soporta `popover`, el panel queda visible en el flujo normal de la página.
 */
export function FiltersPanel({
  filters,
  options,
  view = "tarjetas",
}: {
  filters: TenderFilters;
  options: FilterOptions;
  view?: ViewValue;
}) {
  const tenderTypes = options.tenderTypes.map((option) => ({
    ...option,
    label: tenderTypeShort(option.value) ? `${option.value} · ${tenderTypeShort(option.value)}` : option.label,
  }));
  return (
    <div
      id={FILTERS_PANEL_ID}
      popover="auto"
      aria-labelledby="filtros-titulo"
      className="filters-panel bg-white lg:self-start lg:rounded-lg lg:border lg:border-slate-200 lg:bg-slate-50"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 lg:border-0 lg:pb-0 lg:pt-4">
        <h2 id="filtros-titulo" className="text-base font-semibold text-slate-950">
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

      <form id={FILTERS_FORM_ID} action="/" method="get" className="px-4 pb-4 pt-3">
        {filters.sort !== defaultSort(filters) && <input type="hidden" name="orden" value={filters.sort} />}
        {filters.pageSize !== DEFAULT_PAGE_SIZE && <input type="hidden" name="porPagina" value={filters.pageSize} />}
        {view !== "tarjetas" && <input type="hidden" name="vista" value={view} />}
        {filters.seenAfter && <input type="hidden" name="desde" value={filters.seenAfter} />}

        <div className="space-y-3 pb-4">
          <Field label="Código de licitación" htmlFor="f-codigo">
            <Input id="f-codigo" name="codigo" defaultValue={filters.code} placeholder="Ej. 1234-5-LE26" maxLength={40} autoComplete="off" />
          </Field>
          <Field label="Área de negocio" htmlFor="f-rubro">
            <Select id="f-rubro" name="rubro" defaultValue={filters.rubric ?? ""}>
              <Options values={options.rubrics} placeholder="Todas las áreas" />
            </Select>
          </Field>
          <Field label="Categoría UNSPSC" htmlFor="f-categoria">
            <SuggestInput
              id="f-categoria"
              name="categoria"
              kind="categoria"
              defaultValue={filters.category}
              placeholder="Escribe un producto o un código"
            />
          </Field>
          <p className="text-xs leading-5 text-slate-600">
            El área agrupa oportunidades afines; la categoría usa el código UNSPSC oficial y es más específica.
          </p>
        </div>

        <Group title="Ubicación y organismo" open>
          <Field label="Región" htmlFor="f-region">
            <Select id="f-region" name="region" defaultValue={filters.region ?? ""}>
              <Options values={sortRegions(options.regions)} placeholder="Todas las regiones" />
            </Select>
          </Field>
          <Field label="Comuna" htmlFor="f-comuna">
            <SuggestInput
              id="f-comuna"
              name="comuna"
              kind="comuna"
              regionField="region"
              defaultValue={filters.commune}
              placeholder="Todas las comunas"
            />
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
          <p id="f-organismo-ayuda" className="text-xs leading-5 text-slate-600">
            Elige una sugerencia: el organismo y la comuna se filtran por nombre exacto.
          </p>
        </Group>

        <Group
          title="Estado, monto y tipo"
          open={Boolean(
            filters.status ||
              filters.vigencia ||
              filters.withAmount ||
              filters.tenderType ||
              filters.currency ||
              filters.minAmount !== undefined ||
              filters.maxAmount !== undefined,
          )}
        >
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
          <Field label="Estado" htmlFor="f-estado">
            <Select id="f-estado" name="estado" defaultValue={filters.status ?? ""}>
              <Options values={options.statuses} placeholder="Todos los estados" />
            </Select>
          </Field>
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
          <p id="f-moneda-ayuda" className="text-xs leading-5 text-slate-600">
            El rango de montos se aplica en la moneda elegida (pesos si no eliges otra). No se convierten monedas.
          </p>
          <label htmlFor="f-con-monto" className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-slate-800 lg:min-h-8">
            <input
              id="f-con-monto"
              type="checkbox"
              name="conMonto"
              value="1"
              defaultChecked={Boolean(filters.withAmount)}
              className="size-4 rounded border-slate-400 accent-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            />
            Sólo con monto informado
          </label>
          <Field label="Tipo de licitación" htmlFor="f-tipo">
            <Select id="f-tipo" name="tipo" defaultValue={filters.tenderType ?? ""}>
              <Options values={tenderTypes} placeholder="Todos los tipos" />
            </Select>
          </Field>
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
          <p className="text-xs leading-5 text-slate-600">Fechas en hora de Chile. La publicación se limita a los últimos 7 días.</p>
        </Group>

        <div className="flex gap-2 border-t border-slate-200 pt-4">
          <Button type="submit" variant="dark" className="flex-1">
            Aplicar filtros
          </Button>
          <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
            Limpiar todo
          </Link>
        </div>
      </form>
    </div>
  );
}
