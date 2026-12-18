import { RotateCcw, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import type { FilterOption, FilterOptions, TenderFilters } from "@/lib/types";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium text-slate-700">
      <span>{label}</span>
      {children}
    </label>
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

function FilterForm({ filters, options }: { filters: TenderFilters; options: FilterOptions }) {
  return (
    <form action="/" method="get" className="space-y-5">
      {filters.q && <input type="hidden" name="q" value={filters.q} />}
      <div className="space-y-3">
        <Field label="Código de licitación">
          <Input name="codigo" defaultValue={filters.code} placeholder="Ej. 1234-5-LE26" />
        </Field>
        <Field label="Área de negocio">
          <Select name="rubro" defaultValue={filters.rubric ?? ""}>
            <Options values={options.rubrics} placeholder="Todas las áreas" />
          </Select>
        </Field>
        <Field label="Categoría UNSPSC">
          <Select name="categoria" defaultValue={filters.category ?? ""}>
            <Options values={options.categories} placeholder="Todas las categorías" />
          </Select>
        </Field>
        <p className="text-xs leading-5 text-slate-500">
          El área agrupa oportunidades; la categoría usa el código UNSPSC oficial y es más específica.
        </p>
      </div>

      <details className="group border-t border-slate-200 pt-4" open>
        <summary className="cursor-pointer list-none text-sm font-semibold text-slate-950 marker:hidden">
          Ubicación y organismo
        </summary>
        <div className="mt-3 space-y-3">
          <Field label="Región">
            <Select name="region" defaultValue={filters.region ?? ""}>
              <Options values={options.regions} placeholder="Todas las regiones" />
            </Select>
          </Field>
          <Field label="Comuna">
            <Select name="comuna" defaultValue={filters.commune ?? ""}>
              <Options values={options.communes} placeholder="Todas las comunas" />
            </Select>
          </Field>
          <Field label="Organismo público">
            <Select name="organismo" defaultValue={filters.organization ?? ""}>
              <Options values={options.organizations} placeholder="Todos los organismos" />
            </Select>
          </Field>
        </div>
      </details>

      <details className="group border-t border-slate-200 pt-4">
        <summary className="cursor-pointer list-none text-sm font-semibold text-slate-950 marker:hidden">
          Estado, monto y tipo
        </summary>
        <div className="mt-3 space-y-3">
          <Field label="Estado">
            <Select name="estado" defaultValue={filters.status ?? ""}>
              <Options values={options.statuses} placeholder="Todos los estados" />
            </Select>
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Monto mínimo">
              <Input name="montoMin" type="number" min="0" defaultValue={filters.minAmount} placeholder="0" />
            </Field>
            <Field label="Monto máximo">
              <Input name="montoMax" type="number" min="0" defaultValue={filters.maxAmount} placeholder="Sin tope" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Moneda">
              <Select name="moneda" defaultValue={filters.currency ?? ""}>
                <Options values={options.currencies} placeholder="Todas" />
              </Select>
            </Field>
            <Field label="Tipo">
              <Select name="tipo" defaultValue={filters.tenderType ?? ""}>
                <Options values={options.tenderTypes} placeholder="Todos" />
              </Select>
            </Field>
          </div>
        </div>
      </details>

      <details className="group border-t border-slate-200 pt-4">
        <summary className="cursor-pointer list-none text-sm font-semibold text-slate-950 marker:hidden">
          Fechas y orden
        </summary>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Publicada desde">
              <Input
                name="publicacionDesde"
                type="date"
                min={filters.publishedFrom}
                max={filters.publishedTo}
                defaultValue={filters.publishedFrom}
              />
            </Field>
            <Field label="Publicada hasta">
              <Input
                name="publicacionHasta"
                type="date"
                min={filters.publishedFrom}
                max={filters.publishedTo}
                defaultValue={filters.publishedTo}
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Cierre desde">
              <Input name="cierreDesde" type="date" defaultValue={filters.closingFrom} />
            </Field>
            <Field label="Cierre hasta">
              <Input name="cierreHasta" type="date" defaultValue={filters.closingTo} />
            </Field>
          </div>
          <Field label="Ordenar por">
            <Select name="orden" defaultValue={filters.sort}>
              <option value="recent">Más recientes</option>
              <option value="closing">Próximas a cerrar</option>
              <option value="amount_desc">Mayor monto</option>
              <option value="amount_asc">Menor monto</option>
            </Select>
          </Field>
        </div>
      </details>

      <div className="flex gap-2 border-t border-slate-200 pt-4">
        <Button type="submit" variant="dark" className="flex-1">
          Aplicar filtros
        </Button>
        <Button asChild type="button" variant="outline" size="icon" aria-label="Limpiar filtros">
          <Link href="/">
            <RotateCcw className="size-4" />
          </Link>
        </Button>
      </div>
    </form>
  );
}

export function FiltersPanel({ filters, options }: { filters: TenderFilters; options: FilterOptions }) {
  return (
    <>
      <aside className="hidden self-start rounded-lg bg-slate-50 p-4 lg:block" aria-label="Filtros de búsqueda">
        <div className="mb-4 flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-slate-500" />
          <h2 className="text-base font-semibold text-slate-950">Filtros</h2>
        </div>
        <FilterForm filters={filters} options={options} />
      </aside>
      <details className="rounded-lg border border-slate-200 bg-white lg:hidden">
        <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-slate-950 marker:hidden">
          <SlidersHorizontal className="size-4" />
          Filtros de búsqueda
        </summary>
        <div className="border-t border-slate-200 p-4">
          <FilterForm filters={filters} options={options} />
        </div>
      </details>
    </>
  );
}
