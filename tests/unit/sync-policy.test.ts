import { describe, expect, it } from "vitest";

import { ChileCompraHttpError, ConcurrentRequestError, TicketInvalidError } from "@/lib/chilecompra/errors";
import {
  compareCandidates,
  enrichmentFailureState,
  isSystemicError,
  addCoverage,
  coveragePercent,
  emptyCoverage,
  needsEnrichment,
  nextRefreshForPartial,
  type EnrichmentState,
} from "@/lib/sync/policy";

const now = new Date("2026-12-21T15:00:00.000Z");

function state(overrides: Partial<EnrichmentState> = {}): EnrichmentState {
  return {
    external_code: "1-1-LE26",
    enrichment_status: "pending",
    enrichment_attempts: 0,
    created_at: "2026-12-20T10:00:00.000Z",
    last_enriched_at: null,
    next_enrichment_at: null,
    published_at: null,
    ...overrides,
  };
}

describe("enrichment policy (D-5, B-8)", () => {
  it("moves a never-completed record to the terminal abandoned state after the maximum attempts", () => {
    expect(enrichmentFailureState(state({ enrichment_attempts: 6, enrichment_status: "failed" }), 8, now).enrichment_status).toBe("failed");
    const terminal = enrichmentFailureState(state({ enrichment_attempts: 7, enrichment_status: "failed" }), 8, now);
    expect(terminal).toEqual({ enrichment_status: "abandoned", enrichment_attempts: 8, next_enrichment_at: null });
  });

  it("keeps a complete record complete when a refresh fails", () => {
    const next = enrichmentFailureState(state({ enrichment_status: "complete", enrichment_attempts: 20 }), 8, now);
    expect(next.enrichment_status).toBe("complete");
    expect(next.next_enrichment_at).not.toBeNull();
  });

  it("never requests details for abandoned records", () => {
    expect(needsEnrichment(state({ enrichment_status: "abandoned" }), now.getTime(), now)).toBe(false);
  });

  it("respects cooldowns and refreshes stale complete records", () => {
    const refreshBefore = now.getTime() - 12 * 3_600_000;
    expect(needsEnrichment(undefined, refreshBefore, now)).toBe(true);
    expect(needsEnrichment(state({ next_enrichment_at: "2026-12-21T16:00:00.000Z" }), refreshBefore, now)).toBe(false);
    expect(
      needsEnrichment(state({ enrichment_status: "complete", last_enriched_at: "2026-12-21T10:00:00.000Z" }), refreshBefore, now),
    ).toBe(false);
    expect(
      needsEnrichment(state({ enrichment_status: "complete", last_enriched_at: "2026-12-20T10:00:00.000Z" }), refreshBefore, now),
    ).toBe(true);
  });

  it("re-details a complete record when a listing scheduled a check (B-3)", () => {
    const refreshBefore = now.getTime() - 72 * 3_600_000;
    const complete = { enrichment_status: "complete", last_enriched_at: "2026-12-21T14:00:00.000Z" };
    expect(needsEnrichment(state(complete), refreshBefore, now)).toBe(false);
    expect(needsEnrichment(state({ ...complete, next_enrichment_at: "2026-12-21T14:59:00.000Z" }), refreshBefore, now)).toBe(true);
    expect(needsEnrichment(state({ ...complete, next_enrichment_at: "2026-12-21T18:00:00.000Z" }), refreshBefore, now)).toBe(false);
  });

  it("measures field coverage of processed details", () => {
    const coverage = emptyCoverage();
    addCoverage(coverage, { closing_at: "x", estimated_amount: null, region: "R", items: [1], key_dates: { a: 1 } });
    addCoverage(coverage, { closing_at: null, estimated_amount: 10, region: null, items: [], key_dates: {} });
    expect(coveragePercent(coverage)).toEqual({ details: 2, closingAt: 50, amount: 50, region: 50, items: 50, keyDates: 50 });
    expect(coveragePercent(emptyCoverage())).toBeNull();
  });

  it("schedules detail refreshes without items instead of retrying them every hour", () => {
    expect(nextRefreshForPartial(12, now)).toBe("2026-12-22T03:00:00.000Z");
  });

  it("does not blame a single record for process-wide failures", () => {
    expect(isSystemicError(new TicketInvalidError())).toBe(true);
    expect(isSystemicError(new ConcurrentRequestError())).toBe(true);
    expect(isSystemicError(new ChileCompraHttpError(429, true))).toBe(true);
    expect(isSystemicError(new ChileCompraHttpError(500, true))).toBe(false);
    expect(isSystemicError(new Error("El detalle no contiene Fechas.FechaPublicacion."))).toBe(false);
  });
});

describe("compareCandidates", () => {
  it("puts never-completed codes first and, among them, the ones with fewer failed attempts", () => {
    const states = new Map([
      ["A-1", state({ external_code: "A-1", enrichment_status: "failed", enrichment_attempts: 5, created_at: "2026-12-15T10:00:00.000Z" })],
      ["B-1", state({ external_code: "B-1", enrichment_status: "pending", enrichment_attempts: 0, created_at: "2026-12-20T10:00:00.000Z" })],
      ["C-1", state({ external_code: "C-1", enrichment_status: "complete", enrichment_attempts: 0, created_at: "2026-12-01T10:00:00.000Z" })],
      ["D-1", state({ external_code: "D-1", enrichment_status: "pending", enrichment_attempts: 0, created_at: "2026-12-19T10:00:00.000Z" })],
    ]);
    const ordered = ["A-1", "B-1", "C-1", "D-1"].sort((a, b) => compareCandidates(a, b, states));
    expect(ordered).toEqual(["D-1", "B-1", "A-1", "C-1"]);
  });
});
