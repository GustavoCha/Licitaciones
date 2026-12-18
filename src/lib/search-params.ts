import { z } from "zod";

import { publicDateWindow } from "@/lib/time";
import { SORT_VALUES, type TenderFilters } from "@/lib/types";
import { takeFirst } from "@/lib/utils";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(new Date(`${value}T12:00:00Z`).getTime()));

const amountSchema = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().finite().nonnegative().optional(),
);

function cleanText(value: string | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const clean = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, max);
  return clean || undefined;
}

function cleanDate(value: string | undefined): string | undefined {
  const parsed = dateSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export function parseTenderFilters(raw: RawSearchParams, now = new Date()): TenderFilters {
  const window = publicDateWindow(now);
  const requestedFrom = cleanDate(takeFirst(raw.publicacionDesde));
  const requestedTo = cleanDate(takeFirst(raw.publicacionHasta));
  const from = requestedFrom && requestedFrom > window.from ? requestedFrom : window.from;
  const to = requestedTo && requestedTo < window.to ? requestedTo : window.to;
  const safeFrom = from > to ? to : from;

  const sortInput = takeFirst(raw.orden);
  const sort = SORT_VALUES.includes(sortInput as (typeof SORT_VALUES)[number])
    ? (sortInput as TenderFilters["sort"])
    : "recent";
  const pageValue = z.coerce.number().int().min(1).max(1000).safeParse(takeFirst(raw.pagina));
  const minAmount = amountSchema.safeParse(takeFirst(raw.montoMin));
  const maxAmount = amountSchema.safeParse(takeFirst(raw.montoMax));

  return {
    q: cleanText(takeFirst(raw.q), 120),
    code: cleanText(takeFirst(raw.codigo), 100),
    rubric: cleanText(takeFirst(raw.rubro), 80),
    category: cleanText(takeFirst(raw.categoria), 20),
    region: cleanText(takeFirst(raw.region), 120),
    commune: cleanText(takeFirst(raw.comuna), 120),
    organization: cleanText(takeFirst(raw.organismo), 200),
    status: cleanText(takeFirst(raw.estado), 80),
    minAmount: minAmount.success ? minAmount.data : undefined,
    maxAmount: maxAmount.success ? maxAmount.data : undefined,
    currency: cleanText(takeFirst(raw.moneda), 10)?.toUpperCase(),
    tenderType: cleanText(takeFirst(raw.tipo), 20)?.toUpperCase(),
    publishedFrom: safeFrom,
    publishedTo: to,
    closingFrom: cleanDate(takeFirst(raw.cierreDesde)),
    closingTo: cleanDate(takeFirst(raw.cierreHasta)),
    sort,
    page: pageValue.success ? pageValue.data : 1,
    pageSize: 12,
  };
}

export function withPage(raw: RawSearchParams, page: number): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(raw)) {
    const current = takeFirst(value);
    if (current && key !== "pagina") params.set(key, current);
  }
  if (page > 1) params.set("pagina", String(page));
  const query = params.toString();
  return query ? `/?${query}` : "/";
}
