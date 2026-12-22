import { describe, expect, it } from "vitest";

import { plural, regionShortName, sortRegions, statusTone, tenderTypeLabel, tenderTypeShort } from "@/lib/glossary";

describe("glossary", () => {
  it("explains every tender type of the official dictionary, including LQ", () => {
    expect(tenderTypeLabel("LP")).toContain("1.000 UTM e inferior a 2.000 UTM");
    expect(tenderTypeLabel("lq")).toContain("2.000 UTM e inferior a 5.000 UTM");
    expect(tenderTypeShort("LE")).toBe("Pública, 100 a 1.000 UTM");
    expect(tenderTypeLabel("ZZ")).toBeNull();
    expect(tenderTypeLabel(null)).toBeNull();
  });

  it("pluralizes with Chilean number format", () => {
    expect(plural(1, "ítem", "ítems")).toBe("1 ítem");
    expect(plural(0, "ítem", "ítems")).toBe("0 ítems");
    expect(plural(1234, "licitación", "licitaciones")).toBe("1.234 licitaciones");
  });

  it("orders regions from north to south", () => {
    const regions = [
      "Región de Magallanes y de la Antártica Chilena",
      "Región Metropolitana de Santiago",
      "Región de Arica y Parinacota",
      "Región del Biobío",
      "Región de Ñuble",
    ].map((label) => ({ value: label, label }));
    expect(sortRegions(regions).map((region) => region.label)).toEqual([
      "Región de Arica y Parinacota",
      "Región Metropolitana de Santiago",
      "Región de Ñuble",
      "Región del Biobío",
      "Región de Magallanes y de la Antártica Chilena",
    ]);
  });

  it("keeps closed and awarded tenders neutral", () => {
    expect(statusTone(5)).toBe("open");
    expect(statusTone(6)).toBe("neutral");
    expect(statusTone(8)).toBe("neutral");
    expect(statusTone(18)).toBe("alert");
    expect(statusTone(null)).toBe("neutral");
  });
});

describe("regionShortName", () => {
  it("shortens official region names for narrow lists", () => {
    expect(regionShortName("Región del Libertador General Bernardo O'Higgins")).toBe("O’Higgins");
    expect(regionShortName("Región Metropolitana de Santiago")).toBe("Metropolitana");
    expect(regionShortName("Región de Aysén del General Carlos Ibáñez del Campo")).toBe("Aysén");
    expect(regionShortName("Región Desconocida")).toBe("Desconocida");
  });
});
