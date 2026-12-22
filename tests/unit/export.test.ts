import { describe, expect, it } from "vitest";

import { csvCell, EXPORT_MAX_ROWS, toCsv } from "@/lib/export/csv";
import { tendersFeed, xmlEscape } from "@/lib/export/feed";
import { followedCalendar, foldLine, ICS_DISCLAIMER, icsText, tenderCalendar } from "@/lib/export/ics";
import type { ExportRow, Tender } from "@/lib/types";

const row = (overrides: Partial<ExportRow> = {}): ExportRow => ({
  externalCode: "1234-5-LE26",
  title: "Servicio de aseo",
  status: "Publicada",
  tenderType: "LE",
  organizationName: "Municipalidad de Ejemplo",
  region: "Región de Ñuble",
  commune: "Chillán",
  publishedAt: "2026-12-21T12:30:00.000Z",
  closingAt: "2026-12-30T18:00:00.000Z",
  estimatedAmount: 2450.5,
  currency: "CLF",
  amountVisibility: 1,
  rubrics: "Aseo y mantenimiento",
  officialUrl: "https://buscador.mercadopublico.cl/ficha?code=1234-5-LE26",
  ...overrides,
});

describe("CSV export (G-6)", () => {
  it("neutralizes spreadsheet formulas (CSV injection)", () => {
    for (const value of ["=HYPERLINK(\"http://x\")", "+1+1", "-2+3", "@SUM(A1)", "\tcmd", "\rcmd"]) {
      expect(csvCell(value).replace(/^"/, "").startsWith("'")).toBe(true);
    }
    expect(csvCell("Servicio normal")).toBe("Servicio normal");
  });

  it("quotes separators, quotes and line breaks", () => {
    expect(csvCell('Aseo; "premium"\nanual')).toBe('"Aseo; ""premium""\nanual"');
  });

  it("writes unknown values as empty cells, never as zero", () => {
    const csv = toCsv([row({ estimatedAmount: null, amountVisibility: null, commune: null })]);
    const cells = csv.split("\r\n")[1]!.split(";");
    expect(cells[6]).toBe("");
    expect(cells[9]).toBe("");
    expect(cells[11]).toBe("No informado");
  });

  it("hides the amount the buyer chose not to publish", () => {
    const cells = toCsv([row({ estimatedAmount: 999, amountVisibility: 0 })]).split("\r\n")[1]!.split(";");
    expect(cells[9]).toBe("");
    expect(cells[11]).toBe("No publicado por el organismo");
  });

  it("uses BOM, semicolons, Chilean decimals and Chile time", () => {
    const csv = toCsv([row()]);
    expect(csv.startsWith("\uFEFFCódigo;Nombre;")).toBe(true);
    const cells = csv.split("\r\n")[1]!.split(";");
    expect(cells[7]).toBe("2026-12-21 09:30");
    expect(cells[8]).toBe("2026-12-30 15:00");
    expect(cells[9]).toBe("2450,5");
  });

  it("never writes more than the export cap", () => {
    const rows = Array.from({ length: EXPORT_MAX_ROWS + 5 }, (_, index) => row({ externalCode: `${index}-1-LE26` }));
    expect(toCsv(rows).trim().split("\r\n")).toHaveLength(EXPORT_MAX_ROWS + 1);
  });
});

const tender: Tender = {
  id: "t1",
  externalCode: "1234-5-LE26",
  title: "Servicio de aseo, sanitización; y control",
  description: null,
  status: "Publicada",
  statusCode: 5,
  tenderType: "LE",
  organizationCode: "1",
  organizationName: "Municipalidad de Ejemplo",
  region: "Región de Ñuble",
  commune: "Chillán",
  publishedAt: "2026-12-21T12:30:00.000Z",
  closingAt: "2026-12-30T18:00:00.000Z",
  estimatedAmount: null,
  amountVisibility: 0,
  currency: "CLP",
  officialUrl: "https://buscador.mercadopublico.cl/ficha?code=1234-5-LE26",
  enrichmentStatus: "complete",
  rubrics: [{ slug: "aseo-mantenimiento", name: "Aseo & mantenimiento" }],
  categories: [],
  lastSyncedAt: "2026-12-21T13:00:00.000Z",
  firstSeenAt: "2026-12-21T13:00:00.000Z",
  keyDates: { questionsEnd: "2026-12-23T21:00:00.000Z" },
};

describe("calendar (L-1, G-5)", () => {
  it("escapes RFC 5545 text and folds long lines at 75 octets", () => {
    expect(icsText("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const folded = foldLine(`DESCRIPTION:${"ñ".repeat(80)}`);
    for (const line of folded.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });

  it("includes closing and questions deadline in UTC, with the disclaimer", () => {
    const ics = tenderCalendar(tender, "https://licitafoco.cl/licitaciones/1234-5-LE26", new Date("2026-12-21T15:00:00Z"))!;
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("BEGIN:VCALENDAR");
    expect(unfolded).toContain("DTSTART:20261230T180000Z");
    expect(unfolded).toContain("DTSTART:20261223T210000Z");
    expect(unfolded).toContain("SUMMARY:Cierre de ofertas · 1234-5-LE26");
    expect(unfolded).toContain(icsText(ICS_DISCLAIMER));
    expect(unfolded).toContain("TRIGGER:-P2D");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  it("returns nothing when there are no dates to schedule", () => {
    expect(tenderCalendar({ ...tender, closingAt: null, keyDates: {} }, "https://x")).toBeNull();
  });

  it("joins followed tenders in one named calendar with only upcoming dates", () => {
    const other = { ...tender, externalCode: "777-1-LP26", closingAt: "2026-12-28T15:00:00.000Z", keyDates: {} };
    const now = new Date("2026-12-24T12:00:00Z");
    const ics = followedCalendar([tender, other], (code) => `https://licitafoco.cl/licitaciones/${code}`, now)!;
    const unfolded = ics.replace(/\r\n /g, "");
    expect(unfolded).toContain("X-WR-CALNAME:Licitaciones seguidas en LicitaFoco");
    expect(unfolded.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    // El fin de preguntas (23-dic) ya pasó: no se agenda.
    expect(unfolded).not.toContain("DTSTART:20261223T210000Z");
    expect(unfolded).toContain("UID:777-1-lp26-cierre@licitafoco");
    expect(unfolded).toContain("URL:https://licitafoco.cl/licitaciones/777-1-LP26");
    expect(followedCalendar([tender], () => "https://x", new Date("2027-01-10T00:00:00Z"))).toBeNull();
  });
});

describe("Atom feed (G-4)", () => {
  it("escapes XML and links to the detail page", () => {
    expect(xmlEscape(`<a href="x">&'`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&apos;");
    const xml = tendersFeed({
      items: [tender],
      siteUrl: "https://licitafoco.cl",
      selfUrl: "https://licitafoco.cl/feed.xml?q=aseo",
      searchUrl: "https://licitafoco.cl/?q=aseo",
      subtitle: "Búsqueda: aseo",
      now: new Date("2026-12-21T15:00:00Z"),
    });
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="es-CL">');
    expect(xml).toContain("<id>https://licitafoco.cl/licitaciones/1234-5-LE26</id>");
    expect(xml).toContain('label="Aseo &amp; mantenimiento"');
    expect(xml).toContain("No publicado por el organismo");
    expect(xml).toContain("<updated>2026-12-21T13:00:00.000Z</updated>");
  });
});
