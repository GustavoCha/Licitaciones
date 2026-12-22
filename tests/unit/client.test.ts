import { describe, expect, it } from "vitest";

import {
  ChileCompraClient,
  ChileCompraHttpError,
  ChileCompraRecordError,
  ConcurrentRequestError,
  isChileCompraRateLimitError,
  RequestBudget,
  retryDelayMs,
  SerialGate,
  TicketInvalidError,
  BudgetExceededError,
} from "@/lib/chilecompra/client";

import { fixtureText } from "./fixtures";

describe("ChileCompra client policy", () => {
  it("backs off for at least one minute after HTTP 429", () => {
    expect(retryDelayMs(0, 429, undefined, 0)).toBe(60_000);
    expect(retryDelayMs(0, 429, 90_000, 0)).toBe(90_000);
    expect(retryDelayMs(0, 429, 300_000, 0)).toBe(120_000);
  });

  it("identifies rate-limit errors without confusing HTTP 500", () => {
    expect(isChileCompraRateLimitError(new ChileCompraHttpError(429, true))).toBe(true);
    expect(isChileCompraRateLimitError(new ChileCompraHttpError(500, true))).toBe(false);
  });

  it("ends a run at its deadline as if the request budget were spent", () => {
    let clock = 0;
    const budget = new RequestBudget(100, { deadline: 60_000, msPerRequest: 8_000, now: () => clock });
    // Lo que queda se mide también en tiempo: 60 s a 8 s por solicitud son 7.
    expect(budget.remaining).toBe(7);
    budget.consume();
    clock = 59_000;
    expect(budget.remaining).toBe(0);
    expect(budget.expired).toBe(false);
    clock = 60_000;
    expect(budget.expired).toBe(true);
    expect(() => budget.consume()).toThrow(BudgetExceededError);
    expect(budget.used).toBe(1);
  });

  it("keeps the request-only budget unchanged without a deadline", () => {
    const budget = new RequestBudget(2);
    budget.consume();
    budget.consume();
    expect(budget.remaining).toBe(0);
    expect(budget.expired).toBe(false);
    expect(() => budget.consume()).toThrow(BudgetExceededError);
  });
});

type Reply = { status: number; body: string };
const TICKET = "F8537A18-6766-4DEF-9E59-426B4FEE2844";

function fakeClient(replies: Reply[], options: { retryAttempts?: number; budget?: number } = {}) {
  const calls: URL[] = [];
  const sleeps: number[] = [];
  const budget = new RequestBudget(options.budget ?? 50);
  const fetchImpl = (async (input: URL | RequestInfo) => {
    calls.push(new URL(String(input)));
    const reply = replies.shift() ?? { status: 200, body: fixtureText("listing-empty.json") };
    return new Response(reply.body, { status: reply.status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const client = new ChileCompraClient({
    ticket: TICKET,
    budget,
    requestIntervalMs: 0,
    timeoutMs: 5000,
    retryAttempts: options.retryAttempts ?? 1,
    fetchImpl,
    sleep: async (ms) => {
      sleeps.push(ms);
    },
  });
  return { client, calls, sleeps, budget };
}

describe("ChileCompraClient (D-1, D-2, B-1)", () => {
  it("aborts on HTTP 203 without retrying and counts the request in the budget", async () => {
    const { client, calls, budget } = fakeClient([{ status: 203, body: fixtureText("ticket-invalid.json") }]);
    await expect(client.listByDate("2026-12-21")).rejects.toBeInstanceOf(TicketInvalidError);
    expect(calls).toHaveLength(1);
    expect(budget.used).toBe(1);
    expect(client.stats.summary().outcomes).toEqual({ ticket_invalid: 1 });
  });

  it("retries error 10500 with a long wait and counts every attempt", async () => {
    const { client, calls, sleeps, budget } = fakeClient([
      { status: 200, body: fixtureText("concurrent-10500.json") },
      { status: 200, body: fixtureText("listing-date.json") },
    ]);
    await expect(client.listByDate("2026-12-21")).resolves.toHaveLength(2);
    expect(calls).toHaveLength(2);
    expect(budget.used).toBe(2);
    expect(sleeps[0]).toBeGreaterThanOrEqual(15_000);
  });

  it("surfaces 10500 after exhausting retries", async () => {
    const { client } = fakeClient([
      { status: 200, body: fixtureText("concurrent-10500.json") },
      { status: 200, body: fixtureText("concurrent-10500.json") },
    ]);
    await expect(client.detailByCode("1-1-LE26")).rejects.toBeInstanceOf(ConcurrentRequestError);
  });

  it("does not retry a record ChileCompra cannot build (HTTP 500, Codigo 10000)", async () => {
    const { client, calls, sleeps, budget } = fakeClient([
      { status: 500, body: fixtureText("record-error-10000.json") },
      { status: 200, body: fixtureText("detail-complete.json") },
    ]);
    const error = await client.detailByCode("921831-29-LE26").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ChileCompraRecordError);
    expect(calls).toHaveLength(1);
    expect(sleeps).toEqual([]);
    expect(budget.used).toBe(1);
    expect(client.stats.summary().outcomes).toEqual({ upstream_record: 1 });
  });

  it("still retries an HTTP 500 without a record error body", async () => {
    const { client, calls } = fakeClient([
      { status: 500, body: "<html>error</html>" },
      { status: 200, body: fixtureText("listing-date.json") },
    ]);
    await expect(client.listByDate("2026-12-21")).resolves.toHaveLength(2);
    expect(calls).toHaveLength(2);
  });

  it("recognizes 10500 inside a non-2xx body", async () => {
    const { client } = fakeClient([
      { status: 429, body: fixtureText("concurrent-10500.json") },
      { status: 429, body: fixtureText("concurrent-10500.json") },
    ]);
    await expect(client.detailByCode("1-1-LE26")).rejects.toBeInstanceOf(ConcurrentRequestError);
  });

  it("waits at least a minute and retries once after HTTP 429", async () => {
    const { client, sleeps } = fakeClient([
      { status: 429, body: "" },
      { status: 429, body: "" },
    ]);
    await expect(client.listActive()).rejects.toSatisfy(isChileCompraRateLimitError);
    expect(sleeps).toEqual([60_000]);
  });

  it("retries a truncated JSON body", async () => {
    const { client, calls } = fakeClient([
      { status: 200, body: '{"Cantidad":2,"Listado":[' },
      { status: 200, body: fixtureText("listing-date.json") },
    ]);
    await expect(client.listByDate("2026-12-21")).resolves.toHaveLength(2);
    expect(calls).toHaveLength(2);
  });

  it("returns an empty list only for a legitimately empty listing", async () => {
    const { client } = fakeClient([{ status: 200, body: fixtureText("listing-empty.json") }]);
    await expect(client.listByDate("2026-12-21")).resolves.toEqual([]);
  });

  it("returns null detail when the code does not exist", async () => {
    const { client } = fakeClient([{ status: 200, body: fixtureText("listing-empty.json") }]);
    await expect(client.detailByCode("NO-EXISTE")).resolves.toBeNull();
  });

  it("uses estado=activas for the active listing and never leaks the ticket in errors", async () => {
    const { client, calls } = fakeClient([{ status: 200, body: '{"Codigo":10200,"Mensaje":"ticket=' + TICKET + '"}' }]);
    const error = await client.listActive().catch((reason: unknown) => reason);
    expect(calls[0]?.searchParams.get("estado")).toBe("activas");
    expect(client.safeMessage(error)).not.toContain(TICKET);
  });

  it("stops before sending a request when the budget is exhausted", async () => {
    const { client, calls } = fakeClient([], { budget: 1 });
    await client.listByDate("2026-12-21");
    await expect(client.listByDate("2026-12-20")).rejects.toBeInstanceOf(BudgetExceededError);
    expect(calls).toHaveLength(1);
  });
});

describe("SerialGate", () => {
  it("never runs two tasks at the same time, even with concurrent callers", async () => {
    const gate = new SerialGate(0);
    let running = 0;
    let maxRunning = 0;
    const task = async () => {
      running += 1;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    };
    await Promise.all(Array.from({ length: 6 }, () => gate.run(task)));
    expect(maxRunning).toBe(1);
  });

  it("spaces task starts by the configured interval", async () => {
    let clock = 0;
    const starts: number[] = [];
    const gate = new SerialGate(
      3000,
      () => clock,
      async (ms) => {
        clock += ms;
      },
    );
    await Promise.all([1, 2, 3].map(() => gate.run(async () => void starts.push(clock))));
    expect(starts).toEqual([0, 3000, 6000]);
  });

  it("keeps working after a task fails", async () => {
    const gate = new SerialGate(0);
    await expect(gate.run(async () => Promise.reject(new Error("falla")))).rejects.toThrow("falla");
    await expect(gate.run(async () => "ok")).resolves.toBe("ok");
  });
});
