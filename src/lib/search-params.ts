import { z } from "zod";

import { publicDateWindow } from "@/lib/time";
import { PAGE_SIZE_VALUES, SORT_VALUES, VIGENCIA_VALUES, type TenderFilters } from "@/lib/types";
import { isCompraAgil, mechanismFromParam } from "@/lib/mechanism";
import { DEFAULT_PAGE_SIZE, defaultSort } from "@/lib/url";
import { takeFirst } from "@/lib/utils";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  });

const amountSchema = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().finite().nonnegative().max(1e15).optional(),
);

/** Texto libre: sin caracteres de control, espacios colapsados y largo acotado (§5.7). */
function cleanText(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const clean = value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
  return clean || undefined;
}

/** Valores con formato conocido: si no calzan se descartan en vez de llegar a SQL. */
function matching(value: string | undefined, pattern: RegExp, max: number): string | undefined {
  // Se valida el valor completo: truncar antes podría convertir una entrada inválida en válida.
  if (!value || value.length > max * 2) return undefined;
  const clean = cleanText(value, value.length);
  return clean && clean.length <= max && pattern.test(clean) ? clean : undefined;
}

function cleanDate(value: string | undefined): string | undefined {
  const parsed = dateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/**
 * G-2: "novedades desde tu última visita". Acepta una fecha ISO dentro de la ventana pública y no
 * futura; se redondea al minuto para no fragmentar la caché con un valor distinto por segundo.
 */
function cleanSeenAfter(value: string | undefined, windowFrom: string, now: Date): string | undefined {
  if (!value || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/.test(value)) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date > now) return undefined;
  const minimum = new Date(`${windowFrom}T00:00:00Z`).getTime() - 24 * 3_600_000;
  if (date.getTime() < minimum) return undefined;
  date.setUTCSeconds(0, 0);
  return date.toISOString();
}

/**
 * Sin `mecanismo` explícito se muestran licitaciones; pero si se busca un código de Compra Ágil
 * ("…-COT26") se abre directamente esa pestaña, para que el código no "desaparezca".
 */
function mechanism(param: string | undefined, codeOrQuery: string | undefined): TenderFilters["mechanism"] {
  if (param) return mechanismFromParam(param);
  return codeOrQuery && isCompraAgil(codeOrQuery) ? "compra_agil" : "licitacion";
}

export function parseTenderFilters(raw: RawSearchParams, now = new Date()): TenderFilters {
  const window = publicDateWindow(now);
  const requestedFrom = cleanDate(takeFirst(raw.publicacionDesde));
  const requestedTo = cleanDate(takeFirst(raw.publicacionHasta));
  const from = requestedFrom && requestedFrom > window.from ? requestedFrom : window.from;
  const to = requestedTo && requestedTo < window.to ? requestedTo : window.to;
  const safeFrom = from > to ? to : from;

  let closingFrom = cleanDate(takeFirst(raw.cierreDesde));
  let closingTo = cleanDate(takeFirst(raw.cierreHasta));
  if (closingFrom && closingTo && closingFrom > closingTo) [closingFrom, closingTo] = [closingTo, closingFrom];

  const q = cleanText(takeFirst(raw.q), 120);
  const sortInput = takeFirst(raw.orden);
  const requestedSort = SORT_VALUES.find((value) => value === sortInput);
  // "Relevancia" sólo tiene sentido con un texto de búsqueda.
  const sort = requestedSort && (requestedSort !== "relevance" || q) ? requestedSort : defaultSort({ q });

  const pageValue = z.coerce.number().int().min(1).max(400).safeParse(takeFirst(raw.pagina));
  const pageSizeInput = Number(takeFirst(raw.porPagina));
  const pageSize = PAGE_SIZE_VALUES.find((value) => value === pageSizeInput) ?? DEFAULT_PAGE_SIZE;

  const minAmount = amountSchema.safeParse(takeFirst(raw.montoMin));
  const maxAmount = amountSchema.safeParse(takeFirst(raw.montoMax));
  let min = minAmount.success ? minAmount.data : undefined;
  let max = maxAmount.success ? maxAmount.data : undefined;
  if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];

  const vigenciaInput = takeFirst(raw.vigencia);
  const vigencia = VIGENCIA_VALUES.find((value) => value === vigenciaInput);

  return {
    q,
    code: matching(takeFirst(raw.codigo)?.toUpperCase(), /^[A-Z0-9][A-Z0-9-]{0,39}$/, 40),
    rubric: matching(takeFirst(raw.rubro), /^[a-z0-9-]{1,80}$/, 80),
    category: matching(takeFirst(raw.categoria), /^\d{2,8}$/, 8),
    region: cleanText(takeFirst(raw.region), 120),
    commune: cleanText(takeFirst(raw.comuna), 120),
    organization: cleanText(takeFirst(raw.organismo), 200),
    status: cleanText(takeFirst(raw.estado), 60),
    minAmount: min,
    maxAmount: max,
    currency: matching(takeFirst(raw.moneda)?.toUpperCase(), /^[A-Z]{3}$/, 3),
    tenderType: matching(takeFirst(raw.tipo)?.toUpperCase(), /^[A-Z0-9]{2}$/, 2),
    publishedFrom: safeFrom,
    publishedTo: to,
    closingFrom,
    closingTo,
    vigencia,
    withAmount: takeFirst(raw.conMonto) === "1" ? true : undefined,
    seenAfter: cleanSeenAfter(takeFirst(raw.desde), window.from, now),
    mechanism: mechanism(takeFirst(raw.mecanismo), takeFirst(raw.codigo) ?? q),
    sort,
    page: pageValue.success ? pageValue.data : 1,
    pageSize,
  };
}

/** Vista del listado (UX-6). No es un filtro de datos: sólo cambia la presentación. */

