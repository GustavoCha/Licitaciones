import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { anyWordQuery, expandSearch } from "@/lib/search-query";

import { asRole, createDatabase, tenderPayload } from "./harness";

async function ingest(tx: Transaction | PGlite, overrides: Record<string, unknown> = {}) {
  await tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload(overrides))]);
}

function compraAgil(code: string, overrides: Record<string, unknown> = {}) {
  return {
    external_code: code,
    tender_type: null,
    official_url: `https://buscador.mercadopublico.cl/ficha?code=${code}`,
    description: null,
    items: [],
    ...overrides,
  };
}

/** Los dos casos de la comparación con otro buscador del 22-dic-2026, resumidos. */
describe("búsqueda más amplia (migración 0008)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await ingest(db, { external_code: "2000-1-LE26", title: "Servicio de página web corporativa", description: "Diseño y hosting", items: [] });
    await ingest(db, compraAgil("519302-101-COT26", { title: "Mantención del sitio web institucional", description: "Soporte de la plataforma web" }));
    await ingest(
      db,
      compraAgil("1457282-204-COT26", {
        title: "Servicio de vacunación en terreno",
        items: [
          {
            external_item_code: "1",
            product_code: "85111510",
            category_code: null,
            category_name: null,
            product_name: "Servicios de vacunación",
            description: "Acreditar experiencia en este tipo de servicio (Brochure, OC MP, pagina web, etc)",
            quantity: 1,
            unit_of_measure: "EA",
          },
        ],
      }),
    );
    await ingest(db, { external_code: "2000-2-LE26", title: "Arriendo de sitio eriazo", description: null, items: [] });
    await ingest(db, { external_code: "2000-3-LE26" }); // "Servicio de aseo industrial"
  });
  afterAll(async () => db.close());

  async function search(q: string, alternatives: string[] | null, mechanism = "todas"): Promise<string[]> {
    return asRole(db, "anon", async (tx) =>
      (
        await tx.query<{ external_code: string }>(
          "select external_code from public.search_tenders(p_q => $1, p_sort => 'relevance', p_mechanism => $2, p_q_alt => $3::text[])",
          [q, mechanism, alternatives],
        )
      ).rows.map((row) => row.external_code),
    );
  }

  it("sin variantes exige todas las palabras, como antes", async () => {
    expect((await search("pagina web", null)).sort()).toEqual(["1457282-204-COT26", "2000-1-LE26"]);
  });

  it("con sinónimos encuentra «sitio web» y lo deja después de las coincidencias exactas", async () => {
    const { variants } = expandSearch("pagina web");
    const codes = await search("pagina web", variants);
    expect(codes).toHaveLength(3);
    expect(codes.at(-1)).toBe("519302-101-COT26");
    // Cada variante exige todas sus palabras: "sitio eriazo" no tiene "web".
    expect(codes).not.toContain("2000-2-LE26");
  });

  it("usa como máximo 8 variantes", async () => {
    const junk = Array.from({ length: 8 }, (_, index) => `palabrainexistente${index}`);
    expect(await search("pagina web", [...junk, "sitio web"])).not.toContain("519302-101-COT26");
    expect(await search("pagina web", ["sitio web", ...junk])).toContain("519302-101-COT26");
  });

  it("las facetas cuentan lo mismo que la búsqueda con variantes", async () => {
    const { variants } = expandSearch("pagina web");
    const facets = await asRole(db, "anon", async (tx) =>
      (
        await tx.query<{ f: { total: number; mechanisms: Array<{ value: string; count: number }> } }>(
          "select public.search_facets(p_q => $1, p_mechanism => 'compra_agil', p_q_alt => $2::text[]) as f",
          ["pagina web", variants],
        )
      ).rows[0]!.f,
    );
    expect(facets.total).toBe(2);
    expect(Object.fromEntries(facets.mechanisms.map((item) => [item.value, item.count]))).toEqual({ compra_agil: 2, licitacion: 1 });
  });

  it("«alguna de las palabras» llega como websearch con or", async () => {
    const q = anyWordQuery("vacunacion eriazo")!;
    expect(q).toBe("vacunacion or eriazo");
    expect(await search("vacunacion eriazo", null)).toEqual([]);
    expect((await search(q, null)).sort()).toEqual(["1457282-204-COT26", "2000-2-LE26"]);
  });

  it("con «or» los sinónimos llegan como ramas sueltas y encuentran lo mismo", async () => {
    const q = "pagina web or vacunacion";
    const { variants } = expandSearch(q);
    expect(variants).toEqual(["sitio web or portal web"]);
    expect((await search(q, variants)).sort()).toEqual(["1457282-204-COT26", "2000-1-LE26", "519302-101-COT26"]);
  });

  it("la consulta de texto se calcula una vez por búsqueda, no por fila (migración 0009)", async () => {
    const { rows } = await db.query<{ src: string }>("select prosrc as src from pg_proc where proname = 'tender_matches'");
    expect(rows).toHaveLength(1);
    expect(rows[0]!.src).toMatch(/with params as materialized \(/);
  });

  it("una búsqueda de sólo palabras vacías sigue cayendo al nombre, sin variantes", async () => {
    await expect(search("de la", ["sitio web"])).resolves.toEqual([]);
  });

  it("el estado de sincronización se consulta por fuente; sin argumento es el de licitaciones", async () => {
    await db.query("delete from public.sync_runs");
    await db.query(
      `insert into public.sync_runs (started_at, finished_at, status, source) values
        (now() - interval '7 hours', now() - interval '7 hours', 'success', 'licitaciones'),
        (now() - interval '50 minutes', now() - interval '20 minutes', 'partial', 'compra_agil')`,
    );
    const status = (sql: string) =>
      asRole(db, "anon", async (tx) => (await tx.query<{ status: string; last_successful_at: string }>(sql)).rows[0]!);
    const licitaciones = await status("select * from public.get_sync_status()");
    const compraAgilStatus = await status("select * from public.get_sync_status('compra_agil')");
    const unknown = await status("select * from public.get_sync_status('otra')");
    expect(licitaciones.status).toBe("success");
    expect(compraAgilStatus.status).toBe("partial");
    expect(new Date(compraAgilStatus.last_successful_at).getTime()).toBeGreaterThan(Date.now() - 3_600_000);
    expect(unknown).toEqual(licitaciones);
  });

  it("anon no ejecuta la función privada que arma la consulta", async () => {
    await expect(
      asRole(db, "anon", (tx) => tx.query("select private.search_query('aseo', array['limpieza'])")),
    ).rejects.toThrow(/permission denied/);
  });
});
