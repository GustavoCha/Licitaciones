/**
 * Errores tipados de la API de Mercado Público (hallazgos D-1, D-2 y B-1).
 *
 * ChileCompra entrega varios errores con HTTP 2xx y un cuerpo `{ Codigo, Mensaje }`:
 * - Ticket inválido o revocado: HTTP 203 y `Codigo: 203` (verificado el 21-dic-2026).
 * - Peticiones simultáneas con el mismo ticket: `Codigo: 10500` (reportado por la comunidad,
 *   a veces con HTTP 200 y a veces con HTTP 429).
 * - Error interno al generar el detalle de un código puntual: HTTP 500 y `Codigo: 10000`
 *   ("String or binary data would be truncated"), repetible para el mismo código durante días
 *   (observado el 21-dic-2026 en 36 códigos; otros códigos responden bien en la misma ejecución).
 * Ninguno de esos casos puede interpretarse como "cero licitaciones".
 */

export type ChileCompraErrorKind =
  | "ticket_invalid"
  | "concurrent_requests"
  | "rate_limited"
  | "http"
  | "timeout"
  | "network"
  | "invalid_json"
  | "api_error"
  | "upstream_record"
  | "contract"
  | "count_mismatch"
  | "budget";

export abstract class ChileCompraError extends Error {
  abstract readonly kind: ChileCompraErrorKind;
  /** Puede reintentarse dentro de la misma ejecución. */
  abstract readonly retryable: boolean;
  /** Afecta a todo el proceso (no a una licitación puntual): no debe penalizar registros. */
  abstract readonly systemic: boolean;
}

export class BudgetExceededError extends ChileCompraError {
  readonly kind = "budget";
  readonly retryable = false;
  readonly systemic = true;
  constructor() {
    super("Se agotó el presupuesto configurado de solicitudes a ChileCompra.");
    this.name = "BudgetExceededError";
  }
}

export class TicketInvalidError extends ChileCompraError {
  readonly kind = "ticket_invalid";
  readonly retryable = false;
  readonly systemic = true;
  constructor(apiMessage?: string | null) {
    super(
      `ChileCompra rechazó el ticket (código 203${apiMessage ? `: ${apiMessage}` : ""}). ` +
        "Revisa MERCADO_PUBLICO_TICKET; la ejecución se detuvo sin marcar datos como actualizados.",
    );
    this.name = "TicketInvalidError";
  }
}

export class ConcurrentRequestError extends ChileCompraError {
  readonly kind = "concurrent_requests";
  readonly retryable = true;
  readonly systemic = true;
  constructor(apiMessage?: string | null) {
    super(
      `ChileCompra detectó peticiones simultáneas con el mismo ticket (código 10500${
        apiMessage ? `: ${apiMessage}` : ""
      }). Revisa que no haya otra sincronización usando el ticket.`,
    );
    this.name = "ConcurrentRequestError";
  }
}

export type ApiPayloadProblem = "invalid_json" | "api_error" | "contract" | "count_mismatch";

export class ApiPayloadError extends ChileCompraError {
  readonly retryable: boolean;
  readonly systemic = false;
  constructor(
    readonly kind: ApiPayloadProblem,
    message: string,
    readonly apiCode?: number | null,
  ) {
    super(message);
    this.name = "ApiPayloadError";
    // Un JSON truncado suele ser transitorio; un contrato distinto no se arregla reintentando.
    this.retryable = kind === "invalid_json";
  }
}

export class ChileCompraHttpError extends ChileCompraError {
  readonly kind: "rate_limited" | "http";
  readonly systemic: boolean;
  constructor(
    readonly status: number,
    readonly retryable: boolean,
    readonly retryAfterMs?: number,
  ) {
    super(`ChileCompra respondió HTTP ${status}.`);
    this.name = "ChileCompraHttpError";
    this.kind = status === 429 ? "rate_limited" : "http";
    // Un 5xx puede deberse a un registro puntual: se trata como error del código (con espera
    // creciente) para no reintentarlo cada hora indefinidamente.
    this.systemic = status === 429 || status === 401 || status === 403;
  }
}

/**
 * ChileCompra no logra generar la respuesta de un código puntual (HTTP 500, `Codigo: 10000`).
 * No se reintenta en la misma ejecución (fallaría igual) y cuenta como intento del código, para
 * que la espera creciente y el estado `abandoned` limiten la cuota que consume.
 */
export class ChileCompraRecordError extends ChileCompraError {
  readonly kind = "upstream_record";
  readonly retryable = false;
  readonly systemic = false;
  constructor(
    readonly status: number,
    readonly apiCode: number,
  ) {
    super(`ChileCompra no pudo generar la respuesta de este código (HTTP ${status}, código ${apiCode}).`);
    this.name = "ChileCompraRecordError";
  }
}

export class ChileCompraTimeoutError extends ChileCompraError {
  readonly kind = "timeout";
  readonly retryable = true;
  readonly systemic = false;
  constructor() {
    super("La solicitud a ChileCompra excedió el tiempo máximo.");
    this.name = "ChileCompraTimeoutError";
  }
}

export class ChileCompraNetworkError extends ChileCompraError {
  readonly kind = "network";
  readonly retryable = true;
  readonly systemic = false;
  constructor() {
    super("No fue posible conectar con ChileCompra.");
    this.name = "ChileCompraNetworkError";
  }
}

export function isChileCompraRateLimitError(error: unknown): error is ChileCompraHttpError {
  return error instanceof ChileCompraHttpError && error.status === 429;
}

/** Errores que deben detener la ejecución completa en vez de reintentar el siguiente código. */
export function shouldStopRun(error: unknown): boolean {
  return (
    error instanceof TicketInvalidError ||
    error instanceof BudgetExceededError ||
    error instanceof ConcurrentRequestError ||
    (error instanceof ChileCompraHttpError && [401, 403, 429].includes(error.status))
  );
}

export function errorKind(error: unknown): ChileCompraErrorKind | "unknown" {
  return error instanceof ChileCompraError ? error.kind : "unknown";
}

const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/**
 * Elimina credenciales de cualquier texto antes de registrarlo: parámetros `ticket=`,
 * cabeceras `ticket:`, el valor exacto del ticket si se conoce y cualquier UUID (formato del ticket).
 */
export function redactSecrets(text: string, secrets: Array<string | undefined> = []): string {
  let result = text
    .replace(/ticket=[^&\s"']+/gi, "ticket=[REDACTED]")
    .replace(/(ticket["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, "$1[REDACTED]")
    .replace(UUID_PATTERN, "[REDACTED]");
  for (const secret of secrets) {
    if (secret && secret.length >= 6) result = result.split(secret).join("[REDACTED]");
  }
  return result;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

function apiMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const clean = redactSecrets(value.replace(/[\u0000-\u001F\u007F]/g, " ").trim()).slice(0, 200);
  return clean || null;
}

/**
 * Interpreta una respuesta no exitosa. El cuerpo no se registra (puede traer eco de parámetros);
 * sólo se lee su `Codigo` para distinguir ticket, concurrencia y fallas de un registro puntual.
 */
export function interpretErrorResponse(httpStatus: number, bodyText: string, retryAfterMs?: number): ChileCompraError {
  let code: number | null = null;
  try {
    const body: unknown = JSON.parse(bodyText);
    if (isRecord(body)) code = asInteger(body.Codigo);
  } catch {
    // Cuerpo vacío, HTML o truncado: se clasifica sólo por el estado HTTP.
  }
  if (code === 203) return new TicketInvalidError();
  if (code === 10500) return new ConcurrentRequestError();
  if (httpStatus === 500 && code === 10000) return new ChileCompraRecordError(httpStatus, code);
  const retryable = [408, 425, 429, 500, 502, 503, 504].includes(httpStatus);
  return new ChileCompraHttpError(httpStatus, retryable, retryAfterMs);
}

/**
 * Interpreta el cuerpo de una respuesta 2xx de `licitaciones.json`. Devuelve `Listado` sólo si
 * cumple el contrato; en cualquier otro caso lanza un error tipado.
 */
export function interpretListResponse(httpStatus: number, bodyText: string): unknown[] {
  let body: unknown;
  try {
    body = JSON.parse(bodyText);
  } catch {
    if (httpStatus === 203) throw new TicketInvalidError();
    throw new ApiPayloadError("invalid_json", "La respuesta de ChileCompra no es JSON válido.");
  }

  if (!isRecord(body)) {
    if (httpStatus === 203) throw new TicketInvalidError();
    throw new ApiPayloadError("contract", "La respuesta de ChileCompra no tiene la forma esperada.");
  }

  const code = asInteger(body.Codigo);
  const message = apiMessage(body.Mensaje);
  if (httpStatus === 203 || code === 203) throw new TicketInvalidError(message);
  if (code === 10500) throw new ConcurrentRequestError(message);

  const hasListado = Object.prototype.hasOwnProperty.call(body, "Listado");
  if (code !== null && !hasListado) {
    throw new ApiPayloadError(
      "api_error",
      `ChileCompra devolvió el error ${code}${message ? `: ${message}` : ""}.`,
      code,
    );
  }
  if (!Array.isArray(body.Listado)) {
    throw new ApiPayloadError("contract", "La respuesta de ChileCompra no contiene un Listado válido.");
  }

  const quantity = body.Cantidad;
  if (quantity !== undefined && quantity !== null) {
    const expected = asInteger(quantity);
    if (expected === null || expected < 0) {
      throw new ApiPayloadError("contract", "La respuesta de ChileCompra trae una Cantidad inválida.");
    }
    if (expected !== body.Listado.length) {
      throw new ApiPayloadError(
        "count_mismatch",
        `ChileCompra informó Cantidad=${expected}, pero el Listado trae ${body.Listado.length} elementos.`,
      );
    }
  }
  return body.Listado;
}
