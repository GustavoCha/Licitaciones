import {
  BudgetExceededError,
  ChileCompraError,
  ChileCompraHttpError,
  ChileCompraNetworkError,
  ChileCompraTimeoutError,
  ConcurrentRequestError,
  errorKind,
  interpretErrorResponse,
  interpretListResponse,
  isChileCompraRateLimitError,
  redactSecrets,
} from "@/lib/chilecompra/errors";

export {
  ApiPayloadError,
  BudgetExceededError,
  ChileCompraHttpError,
  ChileCompraRecordError,
  ConcurrentRequestError,
  isChileCompraRateLimitError,
  shouldStopRun,
  TicketInvalidError,
} from "@/lib/chilecompra/errors";

const BASE_URL = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - Date.now());
}

export function retryDelayMs(
  attempt: number,
  status?: number,
  retryAfterMs?: number,
  jitterMs = Math.floor(Math.random() * 250),
): number {
  if (status === 429) {
    return Math.min(120_000, Math.max(60_000, retryAfterMs ?? 0));
  }
  const exponential = 600 * 2 ** attempt;
  return Math.min(60_000, retryAfterMs ?? exponential + jitterMs);
}

/** Espera antes de reintentar según el tipo de error. */
export function retryDelayForError(error: unknown, attempt: number, jitterMs?: number): number {
  if (error instanceof ConcurrentRequestError) {
    // Otro proceso usa el mismo ticket: se espera bastante más que el intervalo normal.
    return Math.min(60_000, 15_000 * (attempt + 1));
  }
  if (error instanceof ChileCompraHttpError) {
    return retryDelayMs(attempt, error.status, error.retryAfterMs, jitterMs);
  }
  return retryDelayMs(attempt, undefined, undefined, jitterMs);
}

/** Cada intento, incluidos reintentos y respuestas con error, consume una unidad. */
type BudgetOptions = {
  /** Instante (ms) desde el que no se empieza ninguna solicitud nueva: tope de duración del run. */
  deadline?: number;
  /** Duración estimada de cada solicitud, para traducir el tiempo que queda en solicitudes. */
  msPerRequest?: number;
  now?: () => number;
};

/**
 * Presupuesto de solicitudes de una ejecución. Con `deadline` también limita la duración: pasado
 * ese instante `consume()` se comporta como si se hubiera gastado el presupuesto, para que el run
 * termine ordenado antes de que lo corte el límite del workflow.
 */
export class RequestBudget {
  used = 0;

  constructor(
    readonly maximum: number,
    private readonly options: BudgetOptions = {},
  ) {}

  consume(): void {
    if (this.used >= this.maximum || this.expired) throw new BudgetExceededError();
    this.used += 1;
  }

  /** Se cumplió el plazo de la ejecución. */
  get expired(): boolean {
    const { deadline, now = Date.now } = this.options;
    return deadline !== undefined && now() >= deadline;
  }

  get remaining(): number {
    const left = Math.max(0, this.maximum - this.used);
    const { deadline, msPerRequest, now = Date.now } = this.options;
    if (deadline === undefined) return left;
    if (this.expired) return 0;
    return msPerRequest ? Math.min(left, Math.floor((deadline - now()) / msPerRequest)) : left;
  }
}

type Sleep = (ms: number) => Promise<void>;
const defaultSleep: Sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Ejecuta tareas de a una (D-2). Una tarea empieza sólo cuando la anterior terminó y cuando
 * pasaron al menos `intervalMs` desde el inicio de la anterior: nunca hay dos solicitudes en
 * curso desde el mismo proceso, aunque `SYNC_CONCURRENCY` sea mayor que 1.
 */
export class SerialGate {
  private tail: Promise<void> = Promise.resolve();
  private lastStartAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly intervalMs: number,
    private readonly now: () => number = Date.now,
    private readonly sleep: Sleep = defaultSleep,
  ) {}

  run<T>(task: () => Promise<T>): Promise<T> {
    const result = this.tail.then(async () => {
      const wait = this.lastStartAt + this.intervalMs - this.now();
      if (wait > 0) await this.sleep(wait);
      this.lastStartAt = this.now();
      return task();
    });
    this.tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
}

export type RequestStatsSummary = {
  requests: number;
  outcomes: Record<string, number>;
  latencyP50Ms: number | null;
  latencyP95Ms: number | null;
  latencyMaxMs: number | null;
};

function percentile(sorted: number[], p: number): number | null {
  if (!sorted.length) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? null;
}

/** Métricas por ejecución para `sync_runs.metadata` (sin URLs ni credenciales). */
export class RequestStats {
  private readonly latencies: number[] = [];
  readonly outcomes: Record<string, number> = {};

  record(outcome: string, latencyMs: number): void {
    this.outcomes[outcome] = (this.outcomes[outcome] ?? 0) + 1;
    this.latencies.push(Math.round(latencyMs));
  }

  summary(): RequestStatsSummary {
    const sorted = [...this.latencies].sort((a, b) => a - b);
    return {
      requests: this.latencies.length,
      outcomes: { ...this.outcomes },
      latencyP50Ms: percentile(sorted, 50),
      latencyP95Ms: percentile(sorted, 95),
      latencyMaxMs: sorted.length ? sorted[sorted.length - 1]! : null,
    };
  }
}

export type ChileCompraClientOptions = {
  ticket: string;
  budget: RequestBudget;
  requestIntervalMs: number;
  timeoutMs: number;
  retryAttempts: number;
  fetchImpl?: typeof fetch;
  sleep?: Sleep;
  now?: () => number;
};

export class ChileCompraClient {
  private readonly gate: SerialGate;
  private readonly sleep: Sleep;
  private readonly now: () => number;
  readonly stats = new RequestStats();

  constructor(private readonly options: ChileCompraClientOptions) {
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
    this.gate = new SerialGate(options.requestIntervalMs, this.now, this.sleep);
  }

  async listByDate(dateKey: string): Promise<unknown[]> {
    const [year, month, day] = dateKey.split("-");
    if (!year || !month || !day) throw new Error("Fecha inválida para ChileCompra.");
    return this.fetchList({ fecha: `${day}${month}${year}` });
  }

  /**
   * Todas las licitaciones en estado Publicada, en una sola solicitud (B-2). La respuesta es
   * grande, por lo que admite un timeout propio.
   */
  async listActive(timeoutMs?: number): Promise<unknown[]> {
    return this.fetchList({ estado: "activas" }, timeoutMs);
  }

  async detailByCode(code: string): Promise<unknown | null> {
    const list = await this.fetchList({ codigo: code });
    return list[0] ?? null;
  }

  /** Mensaje apto para logs: sin ticket ni URL. */
  safeMessage(error: unknown): string {
    const message = error instanceof Error ? error.message : "Error desconocido";
    return redactSecrets(message, [this.options.ticket]).slice(0, 1000);
  }

  private async fetchList(params: Record<string, string>, timeoutMs?: number): Promise<unknown[]> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= this.options.retryAttempts; attempt += 1) {
      this.options.budget.consume();
      try {
        return await this.gate.run(() => this.fetchOnce(params, timeoutMs));
      } catch (error) {
        lastError = error;
        const retryable = error instanceof ChileCompraError && error.retryable;
        if (!retryable || attempt >= this.options.retryAttempts) break;
        await this.sleep(retryDelayForError(error, attempt));
      }
    }
    throw lastError ?? new Error("No se recibió respuesta de ChileCompra.");
  }

  private async fetchOnce(params: Record<string, string>, timeoutMs?: number): Promise<unknown[]> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs ?? this.options.timeoutMs);
    const startedAt = this.now();
    try {
      const url = new URL(BASE_URL);
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      url.searchParams.set("ticket", this.options.ticket);
      let response: Response;
      try {
        response = await fetchImpl(url, {
          signal: controller.signal,
          headers: { Accept: "application/json", "User-Agent": "LicitaFoco/0.2" },
          cache: "no-store",
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new ChileCompraTimeoutError();
        throw new ChileCompraNetworkError();
      }
      if (!response.ok) {
        // El cuerpo no se registra (puede contener eco de parámetros); sólo se lee su `Codigo`.
        const body = await response.text().catch(() => "");
        throw interpretErrorResponse(
          response.status,
          body.slice(0, 4000),
          parseRetryAfter(response.headers.get("retry-after")),
        );
      }
      let text: string;
      try {
        text = await response.text();
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new ChileCompraTimeoutError();
        throw new ChileCompraNetworkError();
      }
      const listado = interpretListResponse(response.status, text);
      this.stats.record("ok", this.now() - startedAt);
      return listado;
    } catch (error) {
      this.stats.record(
        isChileCompraRateLimitError(error) ? "rate_limited" : errorKind(error),
        this.now() - startedAt,
      );
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
