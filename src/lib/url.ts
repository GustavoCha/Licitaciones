import { tenderTypeShort } from "@/lib/glossary";
import { MECHANISM_PARAM, mechanismOf } from "@/lib/mechanism";
import { formatDateRange, formatDateTime, publicDateWindow } from "@/lib/time";
import type { FilterOption, FilterOptions, TenderFilters, VigenciaValue } from "@/lib/types";

/** Parámetros de URL (en español, estables para compartir búsquedas). */
export type FilterParam =
  | "q"
  | "codigo"
  | "rubro"
  | "categoria"
  | "region"
  | "comuna"
  | "organismo"
  | "estado"
  | "montoMin"
  | "montoMax"
  | "moneda"
  | "tipo"
  | "publicacionDesde"
  | "publicacionHasta"
  | "cierreDesde"
  | "cierreHasta"
  | "vigencia"
  | "conMonto"
  | "desde"
  | "mecanismo"
  | "orden"
  | "pagina"
  | "porPagina";

export type ParamChanges = Partial<Record<FilterParam, string | number | null>>;

export const DEFAULT_PAGE_SIZE = 25;

/** Con texto de búsqueda se ordena por relevancia (Q-2); sin texto, por publicación reciente. */
export function defaultSort(filters: Pick<TenderFilters, "q">): TenderFilters["sort"] {
  return filters.q ? "relevance" : "recent";
}

export const VIGENCIA_LABELS: Record<VigenciaValue, string> = {
  abiertas: "Abiertas",
  "cierran-hoy": "Cierran hoy",
  "cierran-48h": "Cierran en 48 horas",
};

/** Serializa sólo lo que difiere de los valores por defecto, en un orden estable. */
export function filtersToParams(filters: TenderFilters, now = new Date()): URLSearchParams {
  const window = publicDateWindow(now);
  const params = new URLSearchParams();
  const set = (key: FilterParam, value: string | number | boolean | undefined | null) => {
    if (value === undefined || value === null || value === "" || value === false) return;
    params.set(key, value === true ? "1" : String(value));
  };
  set("q", filters.q);
  set("codigo", filters.code);
  set("rubro", filters.rubric);
  set("categoria", filters.category);
  set("region", filters.region);
  set("comuna", filters.commune);
  set("organismo", filters.organization);
  set("estado", filters.status);
  set("montoMin", filters.minAmount);
  set("montoMax", filters.maxAmount);
  set("moneda", filters.currency);
  set("tipo", filters.tenderType);
  if (filters.publishedFrom !== window.from) set("publicacionDesde", filters.publishedFrom);
  if (filters.publishedTo !== window.to) set("publicacionHasta", filters.publishedTo);
  set("cierreDesde", filters.closingFrom);
  set("cierreHasta", filters.closingTo);
  set("vigencia", filters.vigencia);
  set("conMonto", filters.withAmount);
  set("desde", filters.seenAfter);
  set("mecanismo", MECHANISM_PARAM[mechanismOf(filters)]);
  if (filters.sort !== defaultSort(filters)) set("orden", filters.sort);
  if (filters.page > 1) set("pagina", filters.page);
  if (filters.pageSize !== DEFAULT_PAGE_SIZE) set("porPagina", filters.pageSize);
  return params;
}

/**
 * URL de la portada con cambios aplicados; `null` elimina el parámetro. Cualquier cambio vuelve
 * a la página 1 salvo que `changes` incluya `pagina`.
 */
export function hrefWith(filters: TenderFilters, changes: ParamChanges = {}, now = new Date()): string {
  const params = filtersToParams(filters, now);
  if (!("pagina" in changes)) params.delete("pagina");
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === undefined || value === "") params.delete(key);
    else params.set(key, String(value));
  }
  if (params.get("pagina") === "1") params.delete("pagina");
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

/** Filtro activo presentado como chip removible (UX-1). */
export type ActiveFilter = { key: string; label: string; value: string; remove: ParamChanges };

function optionLabel(options: FilterOption[], value: string): string {
  return options.find((option) => option.value === value)?.label ?? value;
}

const AMOUNT_FORMAT = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });

export function activeFilters(filters: TenderFilters, options: FilterOptions, now = new Date()): ActiveFilter[] {
  const window = publicDateWindow(now);
  const chips: ActiveFilter[] = [];
  const add = (key: FilterParam, label: string, value: string | undefined) => {
    if (value) chips.push({ key, label, value, remove: { [key]: null } });
  };
  add("q", "Búsqueda", filters.q ? `“${filters.q}”` : undefined);
  add("codigo", "Código", filters.code);
  add("rubro", "Área", filters.rubric ? optionLabel(options.rubrics, filters.rubric) : undefined);
  add("categoria", "Categoría", filters.category ? optionLabel(options.categories, filters.category) : undefined);
  add("region", "Región", filters.region);
  add("comuna", "Comuna", filters.commune);
  add("organismo", "Organismo", filters.organization ? optionLabel(options.organizations, filters.organization) : undefined);
  add("estado", "Estado", filters.status);
  add("vigencia", "Vigencia", filters.vigencia ? VIGENCIA_LABELS[filters.vigencia] : undefined);
  add("conMonto", "Monto", filters.withAmount ? "Sólo con monto informado" : undefined);
  add("desde", "Novedades", filters.seenAfter ? `desde ${formatDateTime(filters.seenAfter)}` : undefined);
  const typeHint = (tenderTypeShort(filters.tenderType ?? null) ?? "otro").replace(/^\p{Lu}/u, (letter) => letter.toLocaleLowerCase("es-CL"));
  add("tipo", "Tipo", filters.tenderType ? `${filters.tenderType} (${typeHint})` : undefined);
  const currency = filters.currency ?? (filters.minAmount !== undefined || filters.maxAmount !== undefined ? "CLP" : undefined);
  if (filters.minAmount !== undefined || filters.maxAmount !== undefined) {
    const min = filters.minAmount !== undefined ? AMOUNT_FORMAT.format(filters.minAmount) : null;
    const max = filters.maxAmount !== undefined ? AMOUNT_FORMAT.format(filters.maxAmount) : null;
    const range = min && max ? `${min} a ${max}` : min ? `desde ${min}` : `hasta ${max}`;
    chips.push({ key: "monto", label: "Monto", value: `${range} ${currency}`, remove: { montoMin: null, montoMax: null } });
  }
  if (filters.currency && filters.minAmount === undefined && filters.maxAmount === undefined) {
    add("moneda", "Moneda", filters.currency);
  }
  if (filters.publishedFrom !== window.from || filters.publishedTo !== window.to) {
    chips.push({
      key: "publicacion",
      label: "Publicadas",
      value: formatDateRange(filters.publishedFrom, filters.publishedTo),
      remove: { publicacionDesde: null, publicacionHasta: null },
    });
  }
  if (filters.closingFrom || filters.closingTo) {
    const value =
      filters.closingFrom && filters.closingTo
        ? formatDateRange(filters.closingFrom, filters.closingTo)
        : filters.closingFrom
          ? `desde ${formatDateRange(filters.closingFrom, filters.closingFrom)}`
          : `hasta ${formatDateRange(filters.closingTo!, filters.closingTo!)}`;
    chips.push({ key: "cierre", label: "Cierre", value, remove: { cierreDesde: null, cierreHasta: null } });
  }
  return chips;
}

/** Código de licitación desde el segmento de la URL: decodificado, sin espacios y acotado. */
export function codeFromParam(value: string): string {
  try {
    return decodeURIComponent(value).trim().slice(0, 100);
  } catch {
    return value.trim().slice(0, 100);
  }
}
