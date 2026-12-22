import type { FacetCount, MechanismValue, TenderFilters } from "@/lib/types";

/** Código de Compra Ágil ("1057539-228-COT26"); el mismo criterio que la columna generada en SQL. */
const COMPRA_AGIL_CODE = /-COT\d{2}$/i;

export function isCompraAgil(code: string | null | undefined): boolean {
  return Boolean(code && COMPRA_AGIL_CODE.test(code.trim()));
}

/** Ficha pública de una Compra Ágil en el buscador de Mercado Público. */
export function compraAgilUrl(code: string): string {
  return `https://buscador.mercadopublico.cl/ficha?code=${encodeURIComponent(code)}`;
}

/** Ficha oficial según el mecanismo del código. */
export function officialUrlFor(code: string): string {
  return isCompraAgil(code)
    ? compraAgilUrl(code)
    : `https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=${encodeURIComponent(code)}`;
}

/** Textos que cambian entre una licitación y una compra ágil en filas, vista rápida y ficha. */
export function kindCopy(code: string) {
  const agil = isCompraAgil(code);
  return {
    agil,
    /** Sustantivo con artículo: "la licitación" / "la compra ágil". */
    noun: agil ? "compra ágil" : "licitación",
    amount: agil ? "Monto disponible" : "Monto estimado",
    calendar: agil ? "Calendario de la compra" : "Calendario de la licitación",
  };
}

/** Sin parámetro se muestran licitaciones, como antes de sumar Compra Ágil. */
export function mechanismOf(filters: Pick<TenderFilters, "mechanism">): MechanismValue {
  return filters.mechanism ?? "licitacion";
}

/** Valor en la URL (`?mecanismo=compra-agil`); licitaciones no lleva parámetro. */
export const MECHANISM_PARAM: Record<MechanismValue, string | null> = {
  licitacion: null,
  compra_agil: "compra-agil",
  todas: "todas",
};

/** Portada sin filtros pero con el mismo tipo de compra: "Limpiar todo" no cambia de mecanismo. */
export function mechanismHome(filters: Pick<TenderFilters, "mechanism">): string {
  const param = MECHANISM_PARAM[mechanismOf(filters)];
  return param ? `/?mecanismo=${param}` : "/";
}

export function mechanismFromParam(value: string | undefined): MechanismValue {
  if (value === "compra-agil") return "compra_agil";
  if (value === "todas") return "todas";
  return "licitacion";
}

type MechanismCopy = {
  /** Pestaña. */
  tab: string;
  /** Título de la portada. */
  title: string;
  /** Sustantivo en singular y plural para conteos ("3 compras ágiles"). */
  one: string;
  many: string;
  /** Femenino singular/plural de "encontrada(s)" y "cierra(n)" ya calzan con los tres. */
  searchLabel: string;
  empty: string;
};

export const MECHANISM_COPY: Record<MechanismValue, MechanismCopy> = {
  licitacion: {
    tab: "Licitaciones",
    title: "Licitaciones de los últimos 7 días",
    one: "licitación",
    many: "licitaciones",
    searchLabel: "Buscar licitaciones",
    empty: "No hay licitaciones con estos filtros",
  },
  compra_agil: {
    tab: "Compras ágiles",
    title: "Compras ágiles de los últimos 7 días",
    one: "compra ágil",
    many: "compras ágiles",
    searchLabel: "Buscar compras ágiles",
    empty: "No hay compras ágiles con estos filtros",
  },
  todas: {
    tab: "Todas",
    title: "Licitaciones y compras ágiles de los últimos 7 días",
    one: "compra pública",
    many: "compras públicas",
    searchLabel: "Buscar licitaciones y compras ágiles",
    empty: "No hay resultados con estos filtros",
  },
};

/**
 * Conteos de las pestañas cuando la vista actual pasó a "alguna de las palabras": cada pestaña
 * anuncia lo que mostrará al abrirla, que son sus coincidencias con todas las palabras si las hay
 * y, si no, las que tienen alguna. "Todas" va explícito porque ya no es la suma de las otras dos.
 */
export function looseMechanismCounts(strict: FacetCount[], loose: FacetCount[]): FacetCount[] {
  const count = (list: FacetCount[], value: string) => list.find((item) => item.value === value)?.count ?? 0;
  const pick = (value: MechanismValue) => (count(strict, value) > 0 ? count(strict, value) : count(loose, value));
  const strictAll = count(strict, "licitacion") + count(strict, "compra_agil");
  const looseAll = count(loose, "licitacion") + count(loose, "compra_agil");
  return [
    { value: "licitacion", label: MECHANISM_COPY.licitacion.tab, count: pick("licitacion") },
    { value: "compra_agil", label: MECHANISM_COPY.compra_agil.tab, count: pick("compra_agil") },
    { value: "todas", label: MECHANISM_COPY.todas.tab, count: strictAll > 0 ? strictAll : looseAll },
  ];
}
