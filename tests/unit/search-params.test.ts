import { describe, expect, it } from "vitest";

import { parseTenderFilters } from "@/lib/search-params";

describe("parseTenderFilters", () => {
  const now = new Date("2026-12-18T15:00:00Z");

  it("clamps publication dates to the public seven-day window", () => {
    const result = parseTenderFilters(
      { publicacionDesde: "2020-01-01", publicacionHasta: "2030-01-01" },
      now,
    );
    expect(result.publishedFrom).toBe("2026-12-12");
    expect(result.publishedTo).toBe("2026-12-18");
  });

  it("sanitizes text and rejects invalid numeric input", () => {
    const result = parseTenderFilters({ q: "  software\u0000  ", montoMin: "nope", pagina: "-4" }, now);
    expect(result.q).toBe("software");
    expect(result.minAmount).toBeUndefined();
    expect(result.page).toBe(1);
  });
});
