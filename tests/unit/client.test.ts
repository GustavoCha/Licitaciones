import { describe, expect, it } from "vitest";

import {
  ChileCompraHttpError,
  isChileCompraRateLimitError,
  retryDelayMs,
} from "@/lib/chilecompra/client";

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
});
