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

describe("parseTenderFilters normalization (§5.7)", () => {
  const now = new Date("2026-12-21T15:00:00Z");

  it("uses 25 results per page by default and accepts only 25 or 50", () => {
    expect(parseTenderFilters({}, now).pageSize).toBe(25);
    expect(parseTenderFilters({ porPagina: "50" }, now).pageSize).toBe(50);
    expect(parseTenderFilters({ porPagina: "5000" }, now).pageSize).toBe(25);
  });

  it("rejects values with an unexpected shape instead of passing them to SQL", () => {
    const result = parseTenderFilters(
      { categoria: "43211500' or 1=1", rubro: "Tecnología", tipo: "LEX", moneda: "pesos", codigo: "1234-5-le26" },
      now,
    );
    expect(result.category).toBeUndefined();
    expect(result.rubric).toBeUndefined();
    expect(result.tenderType).toBeUndefined();
    expect(result.currency).toBeUndefined();
    expect(result.code).toBe("1234-5-LE26");
  });

  it("collapses whitespace and bounds the query length", () => {
    const result = parseTenderFilters({ q: `  aseo    industrial ${"x".repeat(300)}` }, now);
    expect(result.q?.startsWith("aseo industrial x")).toBe(true);
    expect(result.q?.length).toBeLessThanOrEqual(120);
  });

  it("swaps inverted amount and closing ranges", () => {
    const result = parseTenderFilters({ montoMin: "500", montoMax: "100", cierreDesde: "2026-12-30", cierreHasta: "2026-12-22" }, now);
    expect([result.minAmount, result.maxAmount]).toEqual([100, 500]);
    expect([result.closingFrom, result.closingTo]).toEqual(["2026-12-22", "2026-12-30"]);
  });

  it("rejects impossible calendar dates", () => {
    expect(parseTenderFilters({ cierreDesde: "2026-02-31" }, now).closingFrom).toBeUndefined();
  });

  it("ignores relevance sort without a query and caps the page number", () => {
    expect(parseTenderFilters({ orden: "relevance" }, now).sort).toBe("recent");
    expect(parseTenderFilters({ orden: "closing" }, now).sort).toBe("closing");
    expect(parseTenderFilters({ pagina: "99999" }, now).page).toBe(1);
  });
});

describe("Phase 1 filters (UX-3, G-2, Q-2)", () => {
  const now = new Date("2026-12-21T15:00:00Z");

  it("sorts by relevance by default only when there is a query", () => {
    expect(parseTenderFilters({ q: "aseo" }, now).sort).toBe("relevance");
    expect(parseTenderFilters({ q: "aseo", orden: "closing" }, now).sort).toBe("closing");
    expect(parseTenderFilters({}, now).sort).toBe("recent");
  });

  it("accepts only known vigencia values and conMonto=1", () => {
    expect(parseTenderFilters({ vigencia: "cierran-48h", conMonto: "1" }, now)).toMatchObject({
      vigencia: "cierran-48h",
      withAmount: true,
    });
    const invalid = parseTenderFilters({ vigencia: "todas'--", conMonto: "true" }, now);
    expect(invalid.vigencia).toBeUndefined();
    expect(invalid.withAmount).toBeUndefined();
  });

  it("accepts a last-visit date inside the window, rounded to the minute", () => {
    expect(parseTenderFilters({ desde: "2026-12-20T10:15:42.123Z" }, now).seenAfter).toBe("2026-12-20T10:15:00.000Z");
    expect(parseTenderFilters({ desde: "2026-12-20T07:15:00-03:00" }, now).seenAfter).toBe("2026-12-20T10:15:00.000Z");
  });

  it("rejects future, ancient or malformed last-visit dates", () => {
    expect(parseTenderFilters({ desde: "2026-12-22T10:00:00Z" }, now).seenAfter).toBeUndefined();
    expect(parseTenderFilters({ desde: "2026-11-01T10:00:00Z" }, now).seenAfter).toBeUndefined();
    expect(parseTenderFilters({ desde: "ayer" }, now).seenAfter).toBeUndefined();
    expect(parseTenderFilters({ desde: "2026-12-20" }, now).seenAfter).toBeUndefined();
  });
});
