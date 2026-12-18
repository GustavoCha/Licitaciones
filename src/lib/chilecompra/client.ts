import { mercadoPublicoResponseSchema } from "@/lib/chilecompra/schemas";

const BASE_URL = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

export class BudgetExceededError extends Error {
  constructor() {
    super("Se agotó el presupuesto configurado de solicitudes a ChileCompra.");
    this.name = "BudgetExceededError";
  }
}

export class RequestBudget {
  used = 0;

  constructor(readonly maximum: number) {}

  consume(): void {
    if (this.used >= this.maximum) throw new BudgetExceededError();
    this.used += 1;
  }
}

class RateGate {
  private queue: Promise<void> = Promise.resolve();
  private lastRequestAt = 0;

  constructor(private readonly intervalMs: number) {}

  async wait(): Promise<void> {
    const current = this.queue.then(async () => {
      const delay = Math.max(0, this.intervalMs - (Date.now() - this.lastRequestAt));
      if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      this.lastRequestAt = Date.now();
    });
    this.queue = current.catch(() => undefined);
    await current;
  }
}

export type ChileCompraClientOptions = {
  ticket: string;
  budget: RequestBudget;
  requestIntervalMs: number;
  timeoutMs: number;
  retryAttempts: number;
};

export class ChileCompraClient {
  private readonly gate: RateGate;

  constructor(private readonly options: ChileCompraClientOptions) {
    this.gate = new RateGate(options.requestIntervalMs);
  }

  async listByDate(dateKey: string): Promise<unknown[]> {
    const [year, month, day] = dateKey.split("-");
    if (!year || !month || !day) throw new Error("Fecha inválida para ChileCompra.");
    return this.fetchList({ fecha: `${day}${month}${year}` });
  }

  async detailByCode(code: string): Promise<unknown | null> {
    const list = await this.fetchList({ codigo: code });
    return list[0] ?? null;
  }

  private async fetchList(params: Record<string, string>): Promise<unknown[]> {
    let lastError: Error | null = null;
    for (let attempt = 0; attempt <= this.options.retryAttempts; attempt += 1) {
      this.options.budget.consume();
      await this.gate.wait();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), this.options.timeoutMs);
      try {
        const url = new URL(BASE_URL);
        for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
        url.searchParams.set("ticket", this.options.ticket);
        const response = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: "application/json", "User-Agent": "LicitaFoco/0.1" },
          cache: "no-store",
        });
        if (!response.ok) {
          const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
          if (!retryable || attempt >= this.options.retryAttempts) {
            throw new Error(`ChileCompra respondió HTTP ${response.status}.`);
          }
          const retryAfter = Number(response.headers.get("retry-after"));
          await this.backoff(attempt, Number.isFinite(retryAfter) ? retryAfter * 1000 : undefined);
          continue;
        }
        const parsed = mercadoPublicoResponseSchema.parse(await response.json());
        return parsed.Listado;
      } catch (error) {
        lastError =
          error instanceof Error && error.name === "AbortError"
            ? new Error("La solicitud a ChileCompra excedió el tiempo máximo.")
            : error instanceof Error
              ? error
              : new Error("Error desconocido consultando ChileCompra.");
        if (attempt >= this.options.retryAttempts) break;
        await this.backoff(attempt);
      } finally {
        clearTimeout(timeout);
      }
    }
    throw lastError ?? new Error("No se recibió respuesta de ChileCompra.");
  }

  private async backoff(attempt: number, retryAfterMs?: number): Promise<void> {
    const exponential = 600 * 2 ** attempt;
    const jitter = Math.floor(Math.random() * 250);
    const delay = Math.min(60_000, retryAfterMs ?? exponential + jitter);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
}
