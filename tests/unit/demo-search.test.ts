import { describe, expect, it } from "vitest";

import { exportDemo, fold, parseQuery, searchDemo, similarDemo, suggestionsDemo } from "@/lib/data/demo";
import { parseTenderFilters } from "@/lib/search-params";

const now = new Date("2026-12-21T15:00:00Z");
const search = (raw: Record<string, string>) => searchDemo(parseTenderFilters(raw, now), now);

describe("demo search mirrors SQL semantics (Q-1..Q-3)", () => {
  it("folds accents like unaccent(lower())", () => {
    expect(fold("Construcción Ñuble")).toBe("construccion nuble");
  });

  it("parses phrases and exclusions like websearch_to_tsquery", () => {
    expect(parseQuery('aseo "recintos deportivos" -arriendo')).toEqual({
      terms: ["aseo"],
      phrases: ["recintos deportivos"],
      excluded: ["arriendo"],
    });
  });

  it("finds text without accents and inside items, explaining why", () => {
    const result = search({ q: "computadores" });
    expect(result.items[0]?.externalCode).toBe("DEMO-6120-5-LE26");
    expect(result.items[0]?.matchedFields).toEqual(expect.arrayContaining(["title", "items"]));
    expect(search({ q: "insumos clinicos" }).total).toBe(1);
  });

  it("applies exclusions and ranks title matches first", () => {
    const withExclusion = search({ q: "aseo -arriendo" });
    expect(withExclusion.items.map((item) => item.externalCode)).toEqual(["DEMO-9901-3-L126"]);
    const ranked = search({ q: "aseo" });
    expect(ranked.items[0]?.matchedFields?.[0]).toBe("title");
    expect(ranked.items.every((item, index, all) => index === 0 || (all[index - 1]!.rank ?? 0) >= (item.rank ?? 0))).toBe(true);
  });

  it("marks the snippet with control characters, never HTML", () => {
    const snippet = search({ q: "plataforma" }).items[0]?.snippet ?? "";
    expect(snippet).toMatch(/\u0002plataforma\u0003/i);
    expect(snippet).not.toContain("<");
  });

  it("filters by vigencia, amount and last visit", () => {
    expect(search({ vigencia: "abiertas" }).items.every((item) => item.statusCode === 5)).toBe(true);
    expect(search({ vigencia: "cierran-48h" }).items.map((item) => item.externalCode).sort()).toEqual([
      "DEMO-1042-18-LE26",
      "DEMO-5510-9-LE26",
    ]);
    expect(search({ conMonto: "1" }).items.some((item) => item.estimatedAmount === null)).toBe(false);
    const since = new Date(now.getTime() - 24 * 3_600_000).toISOString();
    expect(search({ desde: since }).items.map((item) => item.externalCode).sort()).toEqual([
      "DEMO-1042-18-LE26",
      "DEMO-4410-2-LQ26",
    ]);
  });
});

describe("demo public API helpers", () => {
  it("exports at most 1000 rows with the same filters", () => {
    const result = exportDemo(parseTenderFilters({ q: "aseo" }, now), now);
    expect(result.total).toBe(2);
    expect(result.rows.map((row) => row.externalCode)).toContain("DEMO-9901-3-L126");
  });

  it("suggests options by folded text and dependent region", () => {
    // Dos organismos distintos (códigos) pueden compartir nombre, como en SQL.
    const organizations = suggestionsDemo("organismo", { q: "educacion" }, now);
    expect(new Set(organizations.map((option) => option.label))).toEqual(new Set(["Servicio local de educación de ejemplo"]));
    expect(organizations.map((option) => option.value).sort()).toEqual(["DEMO-EDU-04", "DEMO-EDU-08"]);
    expect(suggestionsDemo("comuna", { region: "Región de Ñuble" }, now).map((option) => option.value)).toEqual(["Chillán"]);
  });

  it("offers open similar tenders only", () => {
    const similar = similarDemo("DEMO-5510-9-LE26", 4, now);
    expect(similar.every((item) => item.externalCode !== "DEMO-5510-9-LE26")).toBe(true);
    expect(similarDemo("DEMO-8888", 4, now)).toEqual([]);
  });
});
