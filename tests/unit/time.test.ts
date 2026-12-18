import { describe, expect, it } from "vitest";

import { formatMoney, publicDateWindow, shiftDateKey, timeRemaining } from "@/lib/time";

describe("time helpers", () => {
  it("builds an inclusive seven-day calendar window", () => {
    expect(publicDateWindow(new Date("2026-12-18T15:00:00Z"))).toEqual({
      from: "2026-12-12",
      to: "2026-12-18",
    });
  });

  it("shifts ISO date keys without depending on the host timezone", () => {
    expect(shiftDateKey("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("never formats an unknown amount as zero", () => {
    expect(formatMoney(null, "CLP")).toBe("No informado");
    expect(formatMoney(0, "CLP")).toContain("0");
  });

  it("reports an expired deadline", () => {
    expect(timeRemaining("2026-01-01T00:00:00Z", new Date("2026-01-02T00:00:00Z"))).toBe("Plazo finalizado");
  });
});
