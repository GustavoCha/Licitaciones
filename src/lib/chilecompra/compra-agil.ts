/**
 * Compra Ágil (API Mercado Público v2, "Guía de Uso API Compra Ágil v2", v3.0, mayo de 2026).
 *
 * - Base: https://api2.mercadopublico.cl, autenticación con la cabecera `ticket` (el mismo ticket
 *   de la API v1). Respuestas envueltas en `{ success, trace, payload, errors }`.
 * - Todas las fechas vienen en hora local de Chile, aunque algunas traen un sufijo "Z" que no
 *   corresponde (observado el 22-dic-2026: `fecha_ultimo_cambio "…T10:10:01.400Z"` es 10:10 en
 *   Santiago). Por eso los filtros `cambio_desde`/`publicado_desde` se envían también como hora
 *   local con "Z".
 * - `proveedores_cotizando` trae RUT y razón social de proveedores (pueden ser personas
 *   naturales): nunca se lee ni se persiste. Sólo se guarda el total de ofertas recibidas.
 */
import { createHash } from "node:crypto";

import { z } from "zod";

import {
  ApiPayloadError,
  BudgetExceededError,
  ChileCompraError,
  ChileCompraHttpError,
  ChileCompraNetworkError,
  ChileCompraTimeoutError,
  errorKind,
  isChileCompraRateLimitError,
  redactSecrets,
  TicketInvalidError,
} from "@/lib/chilecompra/errors";
import { RequestBudget, RequestStats, retryDelayForError, SerialGate } from "@/lib/chilecompra/client";
import {
  parseChileCompraDate,
  sanitizeText,
  type NormalizedItem,
  type NormalizedTender,
} from "@/lib/chilecompra/normalizer";
import { compraAgilUrl } from "@/lib/mechanism";
import type { TenderConditions, TenderKeyDates } from "@/lib/types";

export { compraAgilUrl, isCompraAgil as isCompraAgilCode } from "@/lib/mechanism";

/**
 * Regiones por código de la guía (1–16), con el nombre que usa la API v1 (y por lo tanto la
 * base): así el filtro por región reúne licitaciones y compras ágiles. La API v2 trae nombres
 * con espacios sobrantes y variantes ("Región de Tarapacá  ").
 */
export const COMPRA_AGIL_REGIONS: Record<number, string> = {
  1: "Región de Tarapacá",
  2: "Región de Antofagasta",
  3: "Región de Atacama",
  4: "Región de Coquimbo",
  5: "Región de Valparaíso",
  6: "Región del Libertador General Bernardo O´Higgins",
  7: "Región del Maule",
  8: "Región del Biobío",
  9: "Región de la Araucanía",
  10: "Región de los Lagos",
  11: "Región Aysén del General Carlos Ibáñez del Campo",
  12: "Región de Magallanes y de la Antártica",
  13: "Región Metropolitana de Santiago",
  14: "Región de Los Ríos",
  15: "Región de Arica y Parinacota",
  16: "Región del Ñuble",
};

/**
 * Estados de Compra Ágil llevados a los códigos de la API v1, para que vigencia, eventos y
 * filtros funcionen igual. El texto visible es la glosa oficial.
 */
export const COMPRA_AGIL_STATUS: Record<string, { code: number; label: string }> = {
  publicada: { code: 5, label: "Publicada" },
  cerrada: { code: 6, label: "Cerrada" },
  desierta: { code: 7, label: "Desierta" },
  proveedor_seleccionado: { code: 8, label: "Proveedor seleccionado" },
  oc_emitida: { code: 8, label: "OC emitida" },
  cancelada: { code: 18, label: "Cancelada" },
};

export const COMPRA_AGIL_STATES = ["publicada", "cerrada", "desierta", "cancelada", "proveedor_seleccionado"] as const;

const text = z.union([z.string(), z.number().transform(String), z.null()]).optional();
const number = z.union([z.number(), z.string(), z.null()]).optional();

const statusSchema = z.object({ codigo: text, glosa: text }).passthrough().nullable().optional();
const institutionSchema = z
  .object({ organismo_comprador: text, unidad_compra: text, region: number, nombre_region: text })
  .passthrough()
  .nullable()
  .optional();
const callSchema = z
  .object({
    estado_convocatoria: number,
    descripcion: text,
    fecha_cierre_primer_llamado: text,
    fecha_cierre_segundo_llamado: text,
  })
  .passthrough()
  .nullable()
  .optional();

export const compraAgilListItemSchema = z
  .object({
    codigo: z.string().trim().min(3).max(100),
    nombre: text,
    estado: statusSchema,
    convocatoria: callSchema,
    fechas: z
      .object({
        fecha_publicacion: text,
        fecha_cierre: text,
        fecha_ultimo_cambio: text,
        fecha_cierre_primer_llamado: text,
        fecha_cierre_segundo_llamado: text,
      })
      .passthrough()
      .nullable()
      .optional(),
    montos: z.object({ moneda: text, monto_disponible: number }).passthrough().nullable().optional(),
    institucion: institutionSchema,
    resumen: z.object({ total_ofertas_recibidas: number }).passthrough().nullable().optional(),
  })
  .passthrough();

export const compraAgilDetailSchema = compraAgilListItemSchema.extend({
  descripcion: text,
  entrega: z.object({ direccion_entrega: text, plazo_entrega_dias: number }).passthrough().nullable().optional(),
  presupuesto: z
    .object({ moneda: text, presupuesto_estimado: number, monto_disponible: number })
    .passthrough()
    .nullable()
    .optional(),
  productos_solicitados: z
    .array(
      z
        .object({ codigo_producto: text, nombre: text, descripcion: text, cantidad: number, unidad_medida: text })
        .passthrough(),
    )
    .nullable()
    .optional(),
});

export const compraAgilPageSchema = z
  .object({
    items: z.array(z.unknown()),
    paginacion: z
      .object({
        total_paginas: z.coerce.number().int().min(0),
        numero_pagina: z.coerce.number().int().min(0),
        tamano_pagina: z.coerce.number().int().min(0),
        total_resultados: z.coerce.number().int().min(0),
      })
      .passthrough(),
  })
  .passthrough();

export type CompraAgilPage = { items: unknown[]; totalPages: number; totalResults: number; page: number };

type RawListItem = z.infer<typeof compraAgilListItemSchema>;
type RawDetail = z.infer<typeof compraAgilDetailSchema>;

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Fecha de Compra Ágil: siempre hora local de Chile. Un sufijo "Z" (con o sin milisegundos) se
 * descarta porque la API lo agrega sin convertir a UTC.
 */
export function parseCompraAgilDate(value: unknown): string | null {
  const raw = sanitizeText(value, 80);
  if (!raw) return null;
  return parseChileCompraDate(raw.replace(/(\.\d+)?Z$/i, ""));
}

const SANTIAGO_LOCAL = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Instante como hora local de Chile con el sufijo "Z" que espera la API (`2026-12-22T09:00:00Z`). */
export function formatCompraAgilInstant(date: Date): string {
  return `${SANTIAGO_LOCAL.format(date).replace(" ", "T")}Z`;
}

function normalizeRegion(institution: RawListItem["institucion"]): string | null {
  const code = toNumber(institution?.region);
  if (code !== null && COMPRA_AGIL_REGIONS[code]) return COMPRA_AGIL_REGIONS[code];
  return sanitizeText(institution?.nombre_region, 200);
}

export function normalizeCompraAgilStatus(status: RawListItem["estado"]): { code: number | null; label: string } {
  const key = sanitizeText(status?.codigo, 60)?.toLowerCase() ?? "";
  const known = COMPRA_AGIL_STATUS[key];
  const glosa = sanitizeText(status?.glosa, 100);
  return { code: known?.code ?? null, label: glosa ?? known?.label ?? "Sin estado" };
}

function positiveAmount(value: unknown): number | null {
  const amount = toNumber(value);
  return amount === null || amount <= 0 ? null : amount;
}

function currencyCode(value: unknown): string | null {
  const code = sanitizeText(value, 10)?.toUpperCase() ?? null;
  return code && /^[A-Z]{3}$/.test(code) ? code : null;
}

function nonNegativeInteger(value: unknown, max: number): number | undefined {
  const parsed = toNumber(value);
  return parsed !== null && Number.isInteger(parsed) && parsed >= 0 && parsed <= max ? parsed : undefined;
}

function compact<T extends Record<string, unknown>>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined && item !== null)) as Partial<T>;
}

/** Clase UNSPSC (6 dígitos + "00"), el mismo nivel que `CodigoCategoria` en la API v1. */
export function unspscClass(productCode: string | null): string | null {
  return productCode && /^\d{8}$/.test(productCode) ? `${productCode.slice(0, 6)}00` : null;
}

function normalizeItems(products: RawDetail["productos_solicitados"]): NormalizedItem[] {
  return (products ?? []).map((product, index) => {
    const digits = sanitizeText(product.codigo_producto, 30)?.replace(/[^0-9]/g, "") || null;
    const quantity = toNumber(product.cantidad);
    return {
      external_item_code: String(index + 1),
      product_code: digits,
      category_code: unspscClass(digits),
      // El nombre de la clase no viene en la respuesta: se conserva el de la tabla de categorías.
      category_name: null,
      product_name: sanitizeText(product.nombre, 1000) ?? "Producto o servicio sin nombre",
      description: sanitizeText(product.descripcion, 5000),
      quantity: quantity !== null && quantity >= 0 ? quantity : null,
      unit_of_measure: sanitizeText(product.unidad_medida, 200),
    };
  });
}

function keyDates(raw: RawListItem | RawDetail, closingAt: string | null): TenderKeyDates {
  const firstCall =
    parseCompraAgilDate(raw.convocatoria?.fecha_cierre_primer_llamado) ??
    parseCompraAgilDate(raw.fechas?.fecha_cierre_primer_llamado);
  const secondCall =
    parseCompraAgilDate(raw.convocatoria?.fecha_cierre_segundo_llamado) ??
    parseCompraAgilDate(raw.fechas?.fecha_cierre_segundo_llamado);
  return compact({
    // El cierre vigente ya es `closing_at`; el del primer llamado sólo se agrega si difiere.
    firstCallClosing: firstCall && firstCall !== closingAt ? firstCall : undefined,
    secondCallClosing: secondCall && secondCall !== closingAt ? secondCall : undefined,
  }) as TenderKeyDates;
}

function conditions(raw: RawListItem | RawDetail): TenderConditions {
  const detail = raw as RawDetail;
  const deliveryDays = toNumber(detail.entrega?.plazo_entrega_dias);
  const call = toNumber(raw.convocatoria?.estado_convocatoria);
  return compact({
    buyingUnit: sanitizeText(raw.institucion?.unidad_compra, 300) ?? undefined,
    deliveryAddress: sanitizeText(detail.entrega?.direccion_entrega, 300) ?? undefined,
    deliveryDays: deliveryDays !== null && deliveryDays >= 0 && deliveryDays < 10_000 ? deliveryDays : undefined,
    call: call === 1 || call === 2 ? call : undefined,
    offersReceived: nonNegativeInteger(raw.resumen?.total_ofertas_recibidas, 100_000),
  }) as TenderConditions;
}

function withHash(tender: Omit<NormalizedTender, "detail_hash">): NormalizedTender {
  return { ...tender, detail_hash: createHash("sha256").update(JSON.stringify(tender)).digest("hex") };
}

function baseTender(raw: RawListItem | RawDetail, detail: boolean): Omit<NormalizedTender, "detail_hash"> | null {
  const code = sanitizeText(raw.codigo, 100)!;
  const publishedAt = parseCompraAgilDate(raw.fechas?.fecha_publicacion);
  if (!publishedAt) return null;
  const closingAt = parseCompraAgilDate(raw.fechas?.fecha_cierre);
  const status = normalizeCompraAgilStatus(raw.estado);
  const rawDetail = raw as RawDetail;
  const title = sanitizeText(raw.nombre, 1000) ?? `Compra Ágil ${code}`;
  const description = detail ? sanitizeText(rawDetail.descripcion) : null;
  const items = detail ? normalizeItems(rawDetail.productos_solicitados) : [];
  return {
    external_code: code,
    title,
    // La descripción suele repetir el nombre: se omite en ese caso para no duplicarla en la ficha.
    description: description && description !== title ? description : null,
    status: status.label,
    status_code: status.code,
    tender_type: null,
    organization_code: null,
    organization_name: sanitizeText(raw.institucion?.organismo_comprador, 1000),
    region: normalizeRegion(raw.institucion),
    commune: null,
    published_at: publishedAt,
    closing_at: closingAt,
    estimated_amount: positiveAmount(rawDetail.presupuesto?.monto_disponible ?? raw.montos?.monto_disponible),
    amount_visibility: null,
    currency: currencyCode(rawDetail.presupuesto?.moneda ?? raw.montos?.moneda),
    official_url: compraAgilUrl(code),
    enrichment_status: detail && items.length > 0 ? "complete" : "partial",
    items,
    key_dates: keyDates(raw, closingAt),
    conditions: conditions(raw),
    award: null,
  };
}

/** Fila de listado: todo lo que trae el listado, sin descripción ni productos. */
export function normalizeCompraAgilListItem(value: unknown): NormalizedTender | null {
  const tender = baseTender(compraAgilListItemSchema.parse(value), false);
  return tender ? withHash(tender) : null;
}

/** Detalle completo (`/v2/compra-agil/{codigo}`), con productos solicitados. */
export function normalizeCompraAgilDetail(value: unknown): NormalizedTender | null {
  const tender = baseTender(compraAgilDetailSchema.parse(value), true);
  return tender ? withHash(tender) : null;
}

/** Abierta según la API: publicada y con cierre futuro. */
export function isOpenCompraAgil(tender: Pick<NormalizedTender, "status_code" | "closing_at">, now = new Date()): boolean {
  return tender.status_code === 5 && Boolean(tender.closing_at) && new Date(tender.closing_at!).getTime() > now.getTime();
}

// --- Cliente HTTP -------------------------------------------------------------------------------

const BASE_URL = "https://api2.mercadopublico.cl/v2/compra-agil";
export const COMPRA_AGIL_PAGE_SIZE = 50;

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/** Mensaje de la API apto para logs: sin credenciales y acotado. */
function apiErrorMessage(body: Record<string, unknown>): string | null {
  const errors = Array.isArray(body.errors) ? body.errors : [];
  const first = errors.find(isRecord);
  const message = first ? sanitizeText(first.mensaje, 200) : null;
  return message ? redactSecrets(message) : null;
}

/**
 * Interpreta una respuesta de la API v2. 401 (sin cabecera) y 403 (ticket inválido) detienen la
 * ejecución; 429 trae `Retry-After`; `success: "NOK"` o una forma distinta es un error de contrato.
 */
export function interpretCompraAgilResponse(httpStatus: number, bodyText: string, retryAfterMs?: number): unknown {
  if (httpStatus === 403) throw new TicketInvalidError();
  if (httpStatus === 404) return null;
  if (httpStatus < 200 || httpStatus >= 300) {
    const retryable = [408, 425, 429, 500, 502, 503, 504].includes(httpStatus);
    throw new ChileCompraHttpError(httpStatus, retryable, retryAfterMs);
  }
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    throw new ApiPayloadError("invalid_json", "La respuesta de Compra Ágil no es JSON válido.");
  }
  if (!isRecord(body)) throw new ApiPayloadError("contract", "La respuesta de Compra Ágil no tiene la forma esperada.");
  if (body.success !== "OK") {
    const message = apiErrorMessage(body);
    throw new ApiPayloadError("api_error", `Compra Ágil respondió con error${message ? `: ${message}` : ""}.`);
  }
  return body.payload ?? null;
}

type Sleep = (ms: number) => Promise<void>;
const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export type CompraAgilClientOptions = {
  ticket: string;
  budget: RequestBudget;
  requestIntervalMs: number;
  timeoutMs: number;
  retryAttempts: number;
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  now?: () => number;
};

export type CompraAgilListQuery = {
  changedFrom?: Date;
  changedTo?: Date;
  publishedFrom?: Date;
  publishedTo?: Date;
  states?: readonly string[];
  page: number;
  orderBy?: "FechaUltimaModificacion" | "FechaPublicacion";
};

export class CompraAgilClient {
  private readonly gate: SerialGate;
  private readonly sleep: Sleep;
  private readonly now: () => number;
  readonly stats = new RequestStats();

  constructor(private readonly options: CompraAgilClientOptions) {
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
    this.gate = new SerialGate(options.requestIntervalMs, this.now, this.sleep);
  }

  async list(query: CompraAgilListQuery): Promise<CompraAgilPage> {
    const params = new URLSearchParams();
    if (query.changedFrom) params.set("cambio_desde", formatCompraAgilInstant(query.changedFrom));
    if (query.changedTo) params.set("cambio_hasta", formatCompraAgilInstant(query.changedTo));
    if (query.publishedFrom) params.set("publicado_desde", formatCompraAgilInstant(query.publishedFrom));
    if (query.publishedTo) params.set("publicado_hasta", formatCompraAgilInstant(query.publishedTo));
    if (query.states?.length) params.set("estado", query.states.join(","));
    params.set("ordenar_por", query.orderBy ?? "FechaUltimaModificacion");
    params.set("tamano_pagina", String(COMPRA_AGIL_PAGE_SIZE));
    params.set("numero_pagina", String(query.page));
    const payload = await this.request(`${BASE_URL}?${params}`);
    const parsed = compraAgilPageSchema.safeParse(payload);
    if (!parsed.success) throw new ApiPayloadError("contract", "El listado de Compra Ágil no trae items y paginación.");
    return {
      items: parsed.data.items,
      totalPages: parsed.data.paginacion.total_paginas,
      totalResults: parsed.data.paginacion.total_resultados,
      page: parsed.data.paginacion.numero_pagina,
    };
  }

  async detail(code: string): Promise<unknown | null> {
    return this.request(`${BASE_URL}/${encodeURIComponent(code)}`);
  }

  /** Mensaje apto para logs: sin ticket ni URL. */
  safeMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : "Error desconocido";
    return redactSecrets(message, [this.options.ticket]).slice(0, 1000);
  }

  private async request(url: string): Promise<unknown> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.options.retryAttempts; attempt += 1) {
      this.options.budget.consume();
      try {
        return await this.gate.run(() => this.fetchOnce(url));
      } catch (error) {
        lastError = error;
        if (error instanceof BudgetExceededError) break;
        // 429: observado el 22-dic-2026 como limitación por ráfaga (se libera en menos de un
        // minuto), así que se espera 60–120 s y se reintenta una vez, igual que en la API v1. Si se
        // repite, la ejecución se detiene (shouldStopRun).
        const retryable = error instanceof ChileCompraError && error.retryable;
        if (!retryable || attempt >= this.options.retryAttempts) break;
        await this.sleep(retryDelayForError(error, attempt));
      }
    }
    throw lastError ?? new Error("No se recibió respuesta de Compra Ágil.");
  }

  private async fetchOnce(url: string): Promise<unknown> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
    const startedAt = this.now();
    try {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          signal: controller.signal,
          // El ticket va en cabecera (nunca en la URL), como exige la guía v2.
          headers: { Accept: "application/json", "User-Agent": "LicitaFoco/0.2", ticket: this.options.ticket },
          cache: "no-store",
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new ChileCompraTimeoutError();
        throw new ChileCompraNetworkError();
      }
      let body: string;
      try {
        body = await response.text();
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new ChileCompraTimeoutError();
        throw new ChileCompraNetworkError();
      }
      const payload = interpretCompraAgilResponse(
        response.status,
        body.slice(0, 2_000_000),
        parseRetryAfter(response.headers.get("retry-after")),
      );
      this.stats.record("ok", this.now() - startedAt);
      return payload;
    } catch (error) {
      this.stats.record(isChileCompraRateLimitError(error) ? "rate_limited" : errorKind(error), this.now() - startedAt);
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
