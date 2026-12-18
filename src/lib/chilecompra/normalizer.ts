import { createHash } from "node:crypto";

import {
  tenderDetailSchema,
  tenderListItemSchema,
  type RawTenderDetail,
  type RawTenderListItem,
} from "@/lib/chilecompra/schemas";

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
  currency: string | null;
  official_url: string;
  enrichment_status: "complete" | "partial";
  detail_hash: string;
  items: NormalizedItem[];
};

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
  const visibleAmount = toNumber(raw.VisibilidadMonto);
  const amount = visibleAmount === 0 ? null : toNumber(raw.MontoEstimado);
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
    estimated_amount: amount,
    currency,
    official_url: officialTenderUrl(externalCode),
    enrichment_status: items.length > 0 ? ("complete" as const) : ("partial" as const),
    items,
  };
  return {
    ...normalizedWithoutHash,
    detail_hash: createHash("sha256").update(JSON.stringify(normalizedWithoutHash)).digest("hex"),
  };
}
