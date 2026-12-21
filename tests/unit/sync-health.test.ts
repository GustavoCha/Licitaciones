import { describe, expect, it } from "vitest";

import { shouldShowSyncWarning } from "@/lib/sync-health";

describe("sync health warning", () => {
  const now = new Date("2026-12-21T15:00:00.000Z");

  it("hides a transient failed attempt when useful data is recent", () => {
    expect(
      shouldShowSyncWarning(
        { status: "failed", lastSuccessfulAt: "2026-12-21T09:00:00.000Z" },
        now,
      ),
    ).toBe(false);
  });

  it("warns after twelve hours without a useful update", () => {
    expect(
      shouldShowSyncWarning(
        { status: "failed", lastSuccessfulAt: "2026-12-21T03:00:00.000Z" },
        now,
      ),
    ).toBe(true);
    expect(shouldShowSyncWarning({ status: "failed", lastSuccessfulAt: null }, now)).toBe(true);
  });
});
