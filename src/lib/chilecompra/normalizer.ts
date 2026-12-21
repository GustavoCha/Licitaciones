import { createHash } from "node:crypto";

import {
  tenderDetailSchema,
  tenderListItemSchema,
  type RawTenderDetail,
  type RawTenderListItem,
} from "@/lib/chilecompra/schemas";
import type { TenderAward, TenderConditions, TenderKeyDates } from "@/lib/types";

const STATUS_BY_CODE: Record<number, string> = {
  5: "Publicada",
  6: "Cerrada",
  7: "Desierta",
  8: "Adjudicada",
  15: "En evaluación",
  16: "Suspendida",
  18: "Revocada",
  19: "Suspendida",
};

const SANTIAGO_PARTS = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export type NormalizedItem = {
  external_item_code: string | null;
  product_code: string | null;
  category_code: string | null;
  category_name: string | null;
  product_name: string;
  description: string | null;
  quantity: number | null;
  unit_of_measure: string | null;
};

export type NormalizedTender = {
  external_code: string;
  title: string;
  description: string | null;
  status: string;
  status_code: number | null;
  tender_type: string | null;
  organization_code: string | null;
  organization_name: string | null;
  region: string | null;
  commune: string | null;
  published_at: string;
  closing_at: string | null;
  estimated_amount: number | null;
  /** VisibilidadMonto oficial: 1 publica el monto, 0 no lo publica, null no informado. */
  amount_visibility: 0 | 1 | null;
  currency: string | null;
  official_url: string;
  enrichment_status: "complete" | "partial";
  detail_hash: string;
  items: NormalizedItem[];
  /** Fechas clave informadas (claves en camelCase, ISO UTC). */
  key_dates: TenderKeyDates;
  /** Condiciones documentadas, como códigos del diccionario oficial. */
  conditions: TenderConditions;
  /** Adjudicación a nivel de licitación; nunca datos de proveedores. */
  award: TenderAward | null;
};

const KEY_DATE_FIELDS: Array<[keyof TenderKeyDates, string]> = [
  ["questionsStart", "FechaInicio"],
  ["questionsEnd", "FechaFinal"],
  ["answersPublished", "FechaPubRespuestas"],
  ["siteVisit", "FechaVisitaTerreno"],
  ["documentsDelivery", "FechaEntregaAntecedentes"],
  ["technicalOpening", "FechaActoAperturaTecnica"],
  ["economicOpening", "FechaActoAperturaEconomica"],
  ["estimatedAward", "FechaEstimadaAdjudicacion"],
  ["awardedAt", "FechaAdjudicacion"],
  ["estimatedSigning", "FechaEstimadaFirma"],
];

function codeInRange(value: unknown, min: number, max: number): number | undefined {
  const number = toNumber(value);
  return number !== null && Number.isInteger(number) && number >= min && number <= max ? number : undefined;
}

function flag(value: unknown): boolean | undefined {
  const number = toNumber(value);
  return number === 1 ? true : number === 0 ? false : undefined;
}

function compact<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null)) as Partial<T>;
}

export function normalizeKeyDates(fechas: Record<string, unknown> | null | undefined): TenderKeyDates {
  const result: TenderKeyDates = {};
  for (const [key, field] of KEY_DATE_FIELDS) {
    const iso = parseChileCompraDate(fechas?.[field]);
    if (iso) result[key] = iso;
  }
  return result;
}

export function normalizeConditions(raw: RawTenderDetail): TenderConditions {
  const duration = toNumber(raw.TiempoDuracionContrato);
  return compact({
    estimationType: codeInRange(raw.Estimacion, 1, 3),
    paymentModality: codeInRange(raw.Modalidad, 1, 10),
    contractDuration: duration !== null && duration > 0 && duration < 10_000 ? duration : undefined,
    contractDurationUnit: codeInRange(raw.UnidadTiempoDuracionContrato, 1, 5),
    renewable: flag(raw.EsRenovable),
    subcontracting: flag(raw.SubContratacion),
    stages: codeInRange(raw.Etapas, 1, 10),
    deadlineExtension: flag(raw.ExtensionPlazo),
    complaints: codeInRange(raw.CantidadReclamos, 0, 100_000),
    siteVisitAddress: sanitizeText(raw.DireccionVisita, 300) ?? undefined,
    buyingUnit: sanitizeText(raw.Comprador?.NombreUnidad, 300) ?? undefined,
  }) as TenderConditions;
}

const OFFICIAL_HOST = /^https:\/\/([a-z0-9-]+\.)*mercadopublico\.cl\//i;

export function normalizeAward(award: RawTenderDetail["Adjudicacion"]): TenderAward | null {
  if (!award) return null;
  const actUrl = sanitizeText(award.UrlActa, 500);
  const result = compact({
    date: parseChileCompraDate(award.Fecha) ?? undefined,
    number: sanitizeText(award.Numero, 100) ?? undefined,
    bidders: codeInRange(award.NumeroOferentes, 0, 100_000),
    actUrl: actUrl && OFFICIAL_HOST.test(actUrl) ? actUrl : undefined,
  }) as TenderAward;
  return Object.keys(result).length ? result : null;
}

/**
 * Campos con datos personales que nunca se persisten (AGENTS.md): funcionarios, responsables de
 * pago o contrato y proveedores adjudicados (que pueden ser personas naturales).
 */
const PERSONAL_KEY = /^(rut|codigo|nombre|cargo)usuario$|email|fono|telefono|^nombreresponsable|^rutproveedor$|^nombreproveedor$/i;

/** Copia del detalle sin datos personales, para la copia cruda opcional (B-6). */
export function sanitizeRawDetail(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => sanitizeRawDetail(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !PERSONAL_KEY.test(key))
        .map(([key, item]) => [key, sanitizeRawDetail(item)]),
    );
  }
  return value;
}

/**
 * D-3: un monto oculto, ausente, cero o negativo es desconocido (`null`), nunca cero.
 * `VisibilidadMonto = 0` distingue "no publicado por el organismo" de "no informado".
 */
export function normalizeAmount(
  visibilityValue: unknown,
  amountValue: unknown,
): { estimated_amount: number | null; amount_visibility: 0 | 1 | null } {
  const visibilityNumber = toNumber(visibilityValue);
  const amount_visibility = visibilityNumber === 0 ? 0 : visibilityNumber === 1 ? 1 : null;
  const amount = toNumber(amountValue);
  return {
    amount_visibility,
    estimated_amount: amount_visibility === 0 || amount === null || amount <= 0 ? null : amount,
  };
}

function rawString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return String(value);
}

export function sanitizeText(value: unknown, maxLength = 20_000): string | null {
  const raw = rawString(value);
  if (!raw) return null;
  const clean = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean ? clean.slice(0, maxLength) : null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function zonedParts(date: Date): Record<string, number> {
  return Object.fromEntries(
    SANTIAGO_PARTS.formatToParts(date)
      .filter((part) => part.type !== "literal")
      .map((part) => [part.type, Number(part.value)]),
  );
}

export function parseChileCompraDate(value: unknown): string | null {
  const text = sanitizeText(value, 80);
  if (!text) return null;
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(text)) {
    const absolute = new Date(text);
    return Number.isNaN(absolute.getTime()) ? null : absolute.toISOString();
  }
  const match = text.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?/,
  );
  if (!match) {
    const fallback = new Date(text);
    return Number.isNaN(fallback.getTime()) ? null : fallback.toISOString();
  }
  const [, y, m, d, hh = "00", mm = "00", ss = "00", ms = "0"] = match;
  const naiveUtc = Date.UTC(
    Number(y),
    Number(m) - 1,
    Number(d),
    Number(hh),
    Number(mm),
    Number(ss),
    Number(ms.padEnd(3, "0")),
  );
  const firstParts = zonedParts(new Date(naiveUtc));
  const firstAsUtc = Date.UTC(
    firstParts.year!,
    firstParts.month! - 1,
    firstParts.day!,
    firstParts.hour!,
    firstParts.minute!,
    firstParts.second!,
  );
  let result = naiveUtc - (firstAsUtc - naiveUtc);
  const secondParts = zonedParts(new Date(result));
  const secondAsUtc = Date.UTC(
    secondParts.year!,
    secondParts.month! - 1,
    secondParts.day!,
    secondParts.hour!,
    secondParts.minute!,
    secondParts.second!,
  );
  result -= secondAsUtc - naiveUtc;
  const date = new Date(result);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function normalizeCode(value: unknown): string | null {
  const text = sanitizeText(value, 30);
  if (!text) return null;
  const digits = text.replace(/[^0-9]/g, "");
  return digits || null;
}

function normalizedStatus(codeValue: unknown, labelValue: unknown): { code: number | null; label: string } {
  const code = toNumber(codeValue);
  return {
    code,
    label: sanitizeText(labelValue, 100) ?? (code === null ? "Sin estado" : STATUS_BY_CODE[code] ?? `Estado ${code}`),
  };
}

export function officialTenderUrl(code: string): string {
  return `https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=${encodeURIComponent(code)}`;
}

export function normalizeListItem(value: unknown): {
  external_code: string;
  title: string;
  status: string;
  status_code: number | null;
  closing_at: string | null;
  official_url: string;
  enrichment_status: "pending";
  last_synced_at: string;
} {
  const raw: RawTenderListItem = tenderListItemSchema.parse(value);
  const status = normalizedStatus(raw.CodigoEstado, raw.Estado);
  return {
    external_code: sanitizeText(raw.CodigoExterno, 100)!,
    title: sanitizeText(raw.Nombre, 1000) ?? `Licitación ${raw.CodigoExterno}`,
    status: status.label,
    status_code: status.code,
    closing_at: parseChileCompraDate(raw.FechaCierre),
    official_url: officialTenderUrl(raw.CodigoExterno),
    enrichment_status: "pending",
    last_synced_at: new Date().toISOString(),
  };
}

export function normalizeDetail(value: unknown): NormalizedTender | null {
  const raw: RawTenderDetail = tenderDetailSchema.parse(value);
  const externalCode = sanitizeText(raw.CodigoExterno, 100)!;
  const status = normalizedStatus(raw.CodigoEstado, raw.Estado);
  const publishedAt = parseChileCompraDate(raw.Fechas?.FechaPublicacion);
  if (!publishedAt) return null;
  const closingAt =
    parseChileCompraDate(raw.Fechas?.FechaCierre) ?? parseChileCompraDate(raw.FechaCierre);
  const amount = normalizeAmount(raw.VisibilidadMonto, raw.MontoEstimado);
  const currencyText = sanitizeText(raw.Moneda, 10)?.toUpperCase() ?? null;
  const currency = currencyText && /^[A-Z]{3}$/.test(currencyText) ? currencyText : null;
  const seenItemCodes = new Set<string>();
  const items: NormalizedItem[] = (raw.Items?.Listado ?? [])
    .map((item, index) => ({
      external_item_code: sanitizeText(item.Correlativo, 100) ?? String(index + 1),
      product_code: normalizeCode(item.CodigoProducto),
      category_code: normalizeCode(item.CodigoCategoria) ?? normalizeCode(item.CodigoProducto),
      category_name: sanitizeText(item.Categoria, 1000),
      product_name: sanitizeText(item.NombreProducto, 1000) ?? "Producto o servicio sin nombre",
      description: sanitizeText(item.Descripcion, 5000),
      quantity: toNumber(item.Cantidad),
      unit_of_measure: sanitizeText(item.UnidadMedida, 200),
    }))
    .filter((item) => {
      if (!item.external_item_code || seenItemCodes.has(item.external_item_code)) return false;
      seenItemCodes.add(item.external_item_code);
      return true;
    });

  const normalizedWithoutHash = {
    external_code: externalCode,
    title: sanitizeText(raw.Nombre, 1000) ?? `Licitación ${externalCode}`,
    description: sanitizeText(raw.Descripcion),
    status: status.label,
    status_code: status.code,
    tender_type: sanitizeText(raw.Tipo, 20)?.toUpperCase() ?? null,
    organization_code: sanitizeText(raw.Comprador?.CodigoOrganismo, 100),
    organization_name: sanitizeText(raw.Comprador?.NombreOrganismo, 1000),
    region: sanitizeText(raw.Comprador?.RegionUnidad, 200),
    commune: sanitizeText(raw.Comprador?.ComunaUnidad, 200),
    published_at: publishedAt,
    closing_at: closingAt,
    estimated_amount: amount.estimated_amount,
    amount_visibility: amount.amount_visibility,
    currency,
    official_url: officialTenderUrl(externalCode),
    enrichment_status: items.length > 0 ? ("complete" as const) : ("partial" as const),
    items,
    key_dates: normalizeKeyDates(raw.Fechas as Record<string, unknown> | null | undefined),
    conditions: normalizeConditions(raw),
    award: normalizeAward(raw.Adjudicacion),
  };
  return {
    ...normalizedWithoutHash,
    detail_hash: createHash("sha256").update(JSON.stringify(normalizedWithoutHash)).digest("hex"),
  };
}
