import { describe, expect, it } from "vitest";

import {
  canAttemptEnrichment,
  enrichmentRetryDelayHours,
  nextEnrichmentRetryAt,
} from "@/lib/chilecompra/retry";

describe("ChileCompra enrichment retries", () => {
  it("uses bounded exponential backoff", () => {
    expect([1, 2, 3, 4, 5, 6].map(enrichmentRetryDelayHours)).toEqual([1, 2, 4, 8, 16, 24]);
    expect(enrichmentRetryDelayHours(20)).toBe(24);
  });

  it("allows retries only when their cooldown expired", () => {
    const now = new Date("2026-12-18T18:00:00.000Z");
    expect(canAttemptEnrichment(null, now)).toBe(true);
    expect(canAttemptEnrichment("2026-12-18T17:59:59.000Z", now)).toBe(true);
    expect(canAttemptEnrichment("2026-12-18T19:00:00.000Z", now)).toBe(false);
    expect(nextEnrichmentRetryAt(3, now)).toBe("2026-12-18T22:00:00.000Z");
  });
});
