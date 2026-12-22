import { describe, expect, it } from "vitest";

import {
  planCompraAgilRun,
  publicationDayWindows,
  selectDetailCandidates,
  splitWindow,
  type DetailCandidate,
} from "@/lib/sync/compra-agil-plan";

const NOW = new Date("2026-12-22T15:00:00.000Z"); // 12:00 en Santiago
const HOUR = 3_600_000;

const base = { now: NOW, overlapMinutes: 15, snapshotHours: 24 };

describe("plan de sincronización de Compra Ágil", () => {
  it("starts with a full snapshot of published items when there is no cursor", () => {
    const plan = planCompraAgilRun({ ...base, cursor: null, lastSnapshotAt: null });
    expect(plan.mode).toBe("initial");
    expect(plan.snapshot).toBe(true);
    expect(plan.windows).toHaveLength(1);
    expect(plan.windows[0]).toMatchObject({ by: "published", states: ["publicada"], to: NOW });
    expect(plan.syncedUntil).toEqual(NOW);
  });

  it("lists changes since the cursor minus the overlap and skips the snapshot when it is recent", () => {
    const cursor = new Date(NOW.getTime() - HOUR);
    const plan = planCompraAgilRun({ ...base, cursor, lastSnapshotAt: new Date(NOW.getTime() - 2 * HOUR) });
    expect(plan.mode).toBe("incremental");
    expect(plan.snapshot).toBe(false);
    expect(plan.windows).toEqual([{ by: "changed", from: new Date(cursor.getTime() - 15 * 60_000), to: NOW }]);
  });

  it("adds the daily snapshot when it is due", () => {
    const plan = planCompraAgilRun({
      ...base,
      cursor: new Date(NOW.getTime() - HOUR),
      lastSnapshotAt: new Date(NOW.getTime() - 25 * HOUR),
    });
    expect(plan.snapshot).toBe(true);
    expect(plan.windows.map((window) => window.by)).toEqual(["changed", "published"]);
  });

  it("falls back to a snapshot instead of a huge incremental window after a long outage", () => {
    const plan = planCompraAgilRun({ ...base, cursor: new Date(NOW.getTime() - 80 * HOUR), lastSnapshotAt: null });
    expect(plan.mode).toBe("initial");
    expect(plan.windows.map((window) => window.by)).toEqual(["published"]);
  });

  it("backfills day by day in Chile time, newest first, without passing now", () => {
    const windows = publicationDayWindows(3, NOW);
    expect(windows.map((window) => [window.from.toISOString(), window.to.toISOString()])).toEqual([
      ["2026-12-22T03:00:00.000Z", NOW.toISOString()],
      ["2026-12-21T03:00:00.000Z", "2026-12-22T02:59:59.000Z"],
      ["2026-12-20T03:00:00.000Z", "2026-12-21T02:59:59.000Z"],
    ]);
    const plan = planCompraAgilRun({ ...base, cursor: new Date(), lastSnapshotAt: new Date(), backfillDays: 3 });
    expect(plan).toMatchObject({ mode: "initial", snapshot: true });
    expect(plan.windows).toHaveLength(3);
  });

  it("splits windows that hit the API's 10,000-result cap", () => {
    const window = { by: "changed" as const, from: new Date(NOW.getTime() - 4 * HOUR), to: NOW };
    expect(splitWindow(window, 9_000)).toBeNull();
    const halves = splitWindow(window, 10_000)!;
    expect(halves).toHaveLength(2);
    expect(halves[0]!.from).toEqual(window.from);
    expect(halves[1]!.to).toEqual(window.to);
    expect(halves[1]!.from.getTime() - halves[0]!.to.getTime()).toBe(1000);
    // Una ventana de minutos ya no se divide.
    expect(splitWindow({ ...window, from: new Date(NOW.getTime() - 5 * 60_000) }, 10_000)).toBeNull();
  });
});

describe("cola de detalles de Compra Ágil", () => {
  const row = (code: string, overrides: Partial<DetailCandidate> = {}): DetailCandidate => ({
    external_code: code,
    enrichment_status: "partial",
    enrichment_attempts: 0,
    next_enrichment_at: null,
    closing_at: "2026-12-23T15:00:00.000Z",
    ...overrides,
  });

  it("prioritizes never-completed items, fewer failures and the most time left to quote", () => {
    const rows = [
      row("A", { closing_at: "2026-12-24T15:00:00.000Z" }),
      row("B", { closing_at: "2026-12-22T18:00:00.000Z" }),
      row("C", { enrichment_attempts: 2, closing_at: "2026-12-22T16:00:00.000Z" }),
      row("D", { enrichment_status: "complete", next_enrichment_at: "2026-12-22T14:00:00.000Z" }),
    ];
    expect(selectDetailCandidates(rows, NOW, 10).map((item) => item.external_code)).toEqual(["A", "B", "C", "D"]);
    expect(selectDetailCandidates(rows, NOW, 2).map((item) => item.external_code)).toEqual(["A", "B"]);
  });

  it("skips abandoned items, cooldowns and complete items without a pending refresh", () => {
    const rows = [
      row("A", { enrichment_status: "abandoned" }),
      row("B", { enrichment_status: "failed", next_enrichment_at: "2026-12-22T16:00:00.000Z" }),
      row("C", { enrichment_status: "complete" }),
      row("D", { enrichment_status: "complete", next_enrichment_at: "2026-12-22T16:00:00.000Z" }),
      row("E", { enrichment_status: "failed", next_enrichment_at: "2026-12-22T14:59:00.000Z" }),
    ];
    expect(selectDetailCandidates(rows, NOW, 10).map((item) => item.external_code)).toEqual(["E"]);
  });
});
