import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { asRole, createDatabase, tenderPayload } from "./harness";

const HOUR = 3_600_000;

type Facets = {
  total: number;
  closing_days: Array<{ date: string; count: number }>;
  closing_later: number;
  regions: Array<{ value: string; count: number }>;
  rubrics: Array<{ value: string; label: string; count: number }>;
  tender_types: Array<{ value: string; count: number }>;
};

async function ingest(tx: Transaction | PGlite, overrides: Record<string, unknown> = {}) {
  await tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload(overrides))]);
}

const software = {
  product_code: "43231500",
  category_code: "43231500",
  category_name: "Software funcional específico de la empresa",
  product_name: "Licencias de software",
};

/** Fecha calendario de Chile para un instante (igual que `santiagoDateKey`). */
function chileDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

describe("facetas y agenda de cierres", () => {
  let db: PGlite;
  const inThreeDays = new Date(Date.now() + 72 * HOUR);
  const inTwentyDays = new Date(Date.now() + 20 * 24 * HOUR);

  beforeAll(async () => {
    db = await createDatabase();
    const item = (overrides: Record<string, unknown> = {}) => ({
      external_item_code: "1",
      product_code: "76111501",
      category_code: "76111500",
      category_name: "Servicios de limpieza de edificios",
      product_name: "Servicio de aseo",
      description: "Aseo de oficinas",
      quantity: 12,
      unit_of_measure: "Mes",
      ...overrides,
    });
    await ingest(db, { external_code: "F-1", region: "Región de Valparaíso", tender_type: "LE", closing_at: inThreeDays.toISOString(), items: [item()] });
    await ingest(db, { external_code: "F-2", region: "Región de Valparaíso", tender_type: "LP", closing_at: inThreeDays.toISOString(), items: [item()] });
    await ingest(db, {
      external_code: "F-3",
      title: "Licencias de software de gestión",
      region: "Región Metropolitana de Santiago",
      commune: "Santiago",
      tender_type: "LE",
      closing_at: inTwentyDays.toISOString(),
      items: [item(software)],
    });
    await ingest(db, { external_code: "F-4", region: "Región de Ñuble", commune: "Chillán", tender_type: "L1", closing_at: null, items: [item()] });
    // Fuera de la ventana pública: nunca se cuenta.
    await ingest(db, {
      external_code: "F-OLD",
      region: "Región de Valparaíso",
      published_at: new Date(Date.now() - 20 * 24 * HOUR).toISOString(),
      closing_at: inThreeDays.toISOString(),
    });
  });
  afterAll(async () => db.close());

  async function facets(args = ""): Promise<Facets> {
    return asRole(db, "anon", async (tx) => (await tx.query<{ f: Facets }>(`select public.search_facets(${args}) as f`)).rows[0]!.f);
  }

  async function total(args = ""): Promise<number> {
    return asRole(db, "anon", async (tx) => {
      const { rows } = await tx.query<{ total_count: number }>(`select total_count from public.search_tenders(${args})`);
      return Number(rows[0]?.total_count ?? 0);
    });
  }

  it("el total coincide con el de la búsqueda para los mismos filtros", async () => {
    for (const args of ["", "p_region => 'Región de Valparaíso'", "p_tender_type => 'LE'", "p_q => 'software'", "p_rubric => 'aseo-mantenimiento'"]) {
      expect(Number((await facets(args)).total), args || "sin filtros").toBe(await total(args));
    }
    expect(Number((await facets()).total)).toBe(4);
  });

  it("cada faceta se cuenta sin su propio filtro", async () => {
    const result = await facets("p_region => 'Región de Valparaíso'");
    expect(Number(result.total)).toBe(2);
    // Las regiones siguen mostrando las alternativas para poder cambiar de región.
    expect(result.regions.map((region) => region.value).sort()).toEqual([
      "Región Metropolitana de Santiago",
      "Región de Valparaíso",
      "Región de Ñuble",
    ]);
    // Los tipos sí respetan la región elegida.
    expect(result.tender_types).toEqual([
      { value: "LE", count: 1 },
      { value: "LP", count: 1 },
    ]);
    // Con comuna elegida, la faceta de región tampoco se reduce a la comuna.
    const commune = await facets("p_commune => 'Chillán'");
    expect(commune.regions.length).toBe(3);
  });

  it("agrupa por área de negocio con su nombre", async () => {
    const result = await facets();
    const bySlug = Object.fromEntries(result.rubrics.map((rubric) => [rubric.value, rubric]));
    expect(bySlug["aseo-mantenimiento"]).toMatchObject({ label: "Aseo y mantenimiento", count: 3 });
    // El software se clasifica por su código UNSPSC más específico.
    expect(bySlug["desarrollo-software"]?.count).toBe(1);
  });

  it("la agenda cubre hoy y 13 días, ignora su propio filtro y calza con el listado", async () => {
    const result = await facets("p_closing_from => current_date + 3, p_closing_to => current_date + 3");
    expect(result.closing_days).toHaveLength(14);
    expect(result.closing_days[0]?.date).toBe(chileDate(new Date()));
    const day = chileDate(inThreeDays);
    const entry = result.closing_days.find((item) => item.date === day);
    expect(entry?.count).toBe(2);
    expect(Number(result.closing_later)).toBe(1);
    // Al elegir ese día, el listado muestra exactamente esas licitaciones.
    expect(await total(`p_closing_from => '${day}', p_closing_to => '${day}'`)).toBe(2);
  });

  it("anon ejecuta las facetas pero no el núcleo privado de filtros", async () => {
    await expect(
      asRole(db, "anon", (tx) =>
        tx.query(
          "select * from private.tender_matches(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null)",
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
    const { rows } = await db.query<{ definer: boolean; config: string[] }>(
      "select prosecdef as definer, proconfig as config from pg_proc where proname = 'search_facets'",
    );
    expect(rows[0]).toEqual({ definer: true, config: ['search_path=""'] });
  });
});
