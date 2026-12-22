import { describe, expect, it } from "vitest";

import { pageWindow } from "@/components/pagination";
import { mechanismHome } from "@/lib/mechanism";
import { parseTenderFilters } from "@/lib/search-params";
import type { FilterOptions } from "@/lib/types";
import { activeFilters, filtersToParams, hrefWith } from "@/lib/url";

const now = new Date("2026-12-21T15:00:00Z");
const options: FilterOptions = {
  rubrics: [{ value: "aseo-limpieza", label: "Aseo y limpieza" }],
  categories: [{ value: "47131700", label: "Productos de aseo · 47131700" }],
  regions: [],
  communes: [],
  organizations: [],
  statuses: [],
  currencies: [],
  tenderTypes: [],
};

describe("URL state (F-1, UX-1)", () => {
  it("omits defaults so shared URLs stay short", () => {
    expect(filtersToParams(parseTenderFilters({}, now), now).toString()).toBe("");
  });

  it("keeps every active filter when paginating or sorting", () => {
    const filters = parseTenderFilters({ q: "aseo", rubro: "aseo-limpieza", region: "Ñuble", orden: "closing", pagina: "2" }, now);
    const next = new URL(hrefWith(filters, { pagina: 3 }, now), "http://x");
    expect(Object.fromEntries(next.searchParams)).toEqual({
      q: "aseo",
      rubro: "aseo-limpieza",
      region: "Ñuble",
      orden: "closing",
      pagina: "3",
    });
    const sorted = new URL(hrefWith(filters, { orden: "amount_desc" }, now), "http://x");
    expect(sorted.searchParams.get("pagina")).toBeNull();
    expect(sorted.searchParams.get("rubro")).toBe("aseo-limpieza");
  });

  it("removes a single filter and resets the page", () => {
    const filters = parseTenderFilters({ q: "aseo", rubro: "aseo-limpieza", pagina: "4" }, now);
    expect(hrefWith(filters, { rubro: null }, now)).toBe("/?q=aseo");
  });

  it("labels chips with human values and removes amount ranges together", () => {
    const filters = parseTenderFilters({ rubro: "aseo-limpieza", categoria: "47131700", montoMin: "1000000", tipo: "LE" }, now);
    const chips = activeFilters(filters, options, now);
    expect(chips.map((chip) => `${chip.label}: ${chip.value}`)).toEqual([
      "Área: Aseo y limpieza",
      "Categoría: Productos de aseo · 47131700",
      "Tipo: LE (pública, 100 a 1.000 UTM)",
      "Monto: desde 1.000.000 CLP",
    ]);
    expect(chips.at(-1)?.remove).toEqual({ montoMin: null, montoMax: null });
  });
});

describe("Phase 1 URL state", () => {
  it("serializes shortcuts and omits the default relevance sort", () => {
    const filters = parseTenderFilters({ q: "aseo", vigencia: "abiertas", conMonto: "1", desde: "2026-12-20T10:00:00Z" }, now);
    expect(Object.fromEntries(filtersToParams(filters, now))).toEqual({
      q: "aseo",
      vigencia: "abiertas",
      conMonto: "1",
      desde: "2026-12-20T10:00:00.000Z",
    });
  });

  it("keeps an explicit non-default sort when the query is removed", () => {
    const filters = parseTenderFilters({ q: "aseo", orden: "closing" }, now);
    expect(hrefWith(filters, { q: null }, now)).toBe("/?orden=closing");
    const relevance = parseTenderFilters({ q: "aseo" }, now);
    expect(hrefWith(relevance, { q: null }, now)).toBe("/");
  });

  it("labels the new chips", () => {
    const filters = parseTenderFilters({ vigencia: "cierran-hoy", conMonto: "1" }, now);
    expect(activeFilters(filters, options, now).map((chip) => `${chip.label}: ${chip.value}`)).toEqual([
      "Vigencia: Cierran hoy",
      "Monto: Sólo con monto informado",
    ]);
  });
});

describe("pageWindow", () => {
  it("shows first, last and neighbours with gaps", () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(1, 4)).toEqual([1, 2, 3, 4]);
    expect(pageWindow(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
    expect(pageWindow(3, 12)).toEqual([1, 2, 3, 4, null, 12]);
  });
});

describe("mecanismo en la URL", () => {
  it("omits the default (licitaciones) and keeps the other values when filtering", () => {
    expect(filtersToParams(parseTenderFilters({}, now), now).has("mecanismo")).toBe(false);
    const agil = parseTenderFilters({ mecanismo: "compra-agil", region: "Región de Valparaíso" }, now);
    expect(filtersToParams(agil, now).get("mecanismo")).toBe("compra-agil");
    expect(hrefWith(agil, { region: null }, now)).toBe("/?mecanismo=compra-agil");
    expect(hrefWith(parseTenderFilters({ mecanismo: "todas" }, now), { mecanismo: null }, now)).toBe("/");
  });

  it("is a main switch, not a removable chip", () => {
    const chips = activeFilters(parseTenderFilters({ mecanismo: "todas" }, now), options, now);
    expect(chips).toEqual([]);
  });

  it("«Limpiar todo» quita los filtros pero no cambia el tipo de compra", () => {
    expect(mechanismHome(parseTenderFilters({ q: "aseo", region: "Región de Valparaíso" }, now))).toBe("/");
    expect(mechanismHome(parseTenderFilters({ q: "aseo", mecanismo: "compra-agil" }, now))).toBe("/?mecanismo=compra-agil");
    expect(mechanismHome(parseTenderFilters({ mecanismo: "todas", vigencia: "abiertas" }, now))).toBe("/?mecanismo=todas");
  });
});
