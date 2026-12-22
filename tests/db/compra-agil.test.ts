import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { asRole, asService, createDatabase, tenderPayload } from "./harness";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

async function ingest(tx: Transaction | PGlite, overrides: Record<string, unknown> = {}) {
  await tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload(overrides))]);
}

/** Compra Ágil con el formato oficial de código (`…-COTaa`) y la ficha del buscador. */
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

type Facets = { total: number; mechanisms: Array<{ value: string; count: number }> };

describe("Compra Ágil junto a las licitaciones", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    const closing = new Date(Date.now() + 30 * HOUR).toISOString();
    await ingest(db, { external_code: "1000-1-LE26", title: "Servicio de aseo de oficinas", region: "Región de Valparaíso", closing_at: closing });
    await ingest(db, { external_code: "1000-2-LP26", title: "Construcción de sede vecinal", description: "Obra menor", items: [], region: "Región de Valparaíso" });
    await ingest(db, compraAgil("2676-1008-COT26", { title: "Escritorios con instalación", region: "Región Metropolitana de Santiago", closing_at: closing }));
    await ingest(db, compraAgil("2467-916-COT26", { title: "Adquisición de pendrive para aseo", region: "Región de Valparaíso" }));
    await ingest(db, compraAgil("3159-169-COT26", { title: "Elementos de salvataje", region: "Región de Tarapacá", status: "Cerrada", status_code: 6 }));
    // Compra Ágil fuera de la retención propia (14 días), pero dentro de la general (30).
    await ingest(db, compraAgil("1-1-COT26", { published_at: new Date(Date.now() - 20 * DAY).toISOString() }));
  });
  afterAll(async () => db.close());

  async function codes(args = ""): Promise<string[]> {
    return asRole(db, "anon", async (tx) =>
      (await tx.query<{ external_code: string }>(`select external_code from public.search_tenders(${args})`)).rows
        .map((row) => row.external_code)
        .sort(),
    );
  }

  it("deriva el mecanismo del código oficial", async () => {
    const { rows } = await db.query<{ external_code: string; mechanism: string }>(
      "select external_code, mechanism from public.tenders order by external_code",
    );
    const byCode = Object.fromEntries(rows.map((row) => [row.external_code, row.mechanism]));
    expect(byCode["1000-1-LE26"]).toBe("licitacion");
    expect(byCode["2676-1008-COT26"]).toBe("compra_agil");
  });

  it("la búsqueda pública muestra sólo licitaciones por defecto (compatibilidad) y filtra por mecanismo", async () => {
    expect(await codes()).toEqual(["1000-1-LE26", "1000-2-LP26"]);
    expect(await codes("p_mechanism => 'compra_agil'")).toEqual(["2467-916-COT26", "2676-1008-COT26", "3159-169-COT26"]);
    expect(await codes("p_mechanism => 'todas'")).toHaveLength(5);
    expect(await codes("p_q => 'aseo', p_mechanism => 'todas'")).toEqual(["1000-1-LE26", "2467-916-COT26"]);
    expect(await codes("p_vigencia => 'abiertas', p_mechanism => 'compra_agil'")).toEqual(["2467-916-COT26", "2676-1008-COT26"]);
  });

  it("las facetas cuentan cada mecanismo sin su propio filtro y el total calza con la búsqueda", async () => {
    const facets = await asRole(db, "anon", async (tx) =>
      (await tx.query<{ f: Facets }>("select public.search_facets(p_region => 'Región de Valparaíso', p_mechanism => 'compra_agil') as f")).rows[0]!.f,
    );
    expect(facets.total).toBe(1);
    expect(facets.mechanisms).toEqual([
      { value: "compra_agil", count: 1 },
      { value: "licitacion", count: 2 },
    ]);
    expect(await codes("p_region => 'Región de Valparaíso', p_mechanism => 'compra_agil'")).toEqual(["2467-916-COT26"]);
  });

  it("las métricas de la ventana van por mecanismo", async () => {
    const metrics = async (args: string) =>
      asRole(db, "anon", async (tx) => (await tx.query<{ recent: number; open: number }>(`select recent, open from public.get_tender_metrics(${args})`)).rows[0]!);
    expect(Number((await metrics("")).recent)).toBe(2);
    expect(Number((await metrics("'compra_agil'")).recent)).toBe(3);
    expect(Number((await metrics("'compra_agil'")).open)).toBe(2);
    expect(Number((await metrics("'todas'")).recent)).toBe(5);
  });

  it("el listado `activas` de la v1 no marca compras ágiles abiertas como desaparecidas", async () => {
    const active = Array.from({ length: 60 }, (_, index) => `9-${index}-LE26`);
    await asService(db, async (tx) => {
      await tx.query("update public.tenders set last_enriched_at = now() - interval '1 day', next_enrichment_at = null");
      await tx.query("select public.mark_vanished_tenders($1::text[], 6)", [active]);
    });
    const { rows } = await db.query<{ external_code: string }>(
      "select external_code from public.tenders where next_enrichment_at is not null order by external_code",
    );
    expect(rows.map((row) => row.external_code)).toEqual(["1000-1-LE26", "1000-2-LP26"]);
  });

  it("la URL oficial del buscador sólo se acepta para compras ágiles", async () => {
    await expect(
      ingest(db, { external_code: "1000-3-LE26", official_url: "https://buscador.mercadopublico.cl/ficha?code=1000-3-LE26" }),
    ).rejects.toThrow(/tenders_official_url_check/);
  });

  it("aplica la retención propia de Compra Ágil sin tocar licitaciones", async () => {
    await ingest(db, { external_code: "1000-9-LE26", published_at: new Date(Date.now() - 20 * DAY).toISOString() });
    const deleted = await asService(db, async (tx) =>
      Number((await tx.query<{ n: number }>("select public.cleanup_compras_agiles(14) as n")).rows[0]!.n),
    );
    expect(deleted).toBe(1);
    const { rows } = await db.query<{ external_code: string }>("select external_code from public.tenders where external_code in ('1-1-COT26', '1000-9-LE26')");
    expect(rows.map((row) => row.external_code)).toEqual(["1000-9-LE26"]);
  });

  it("el estado público de sincronización ignora las ejecuciones de Compra Ágil", async () => {
    await db.query("delete from public.sync_runs");
    await db.query(
      `insert into public.sync_runs (started_at, finished_at, status, source) values
        (now() - interval '5 hours', now() - interval '5 hours', 'success', 'licitaciones'),
        (now() - interval '10 minutes', now() - interval '5 minutes', 'success', 'compra_agil'),
        (now() - interval '2 minutes', null, 'running', 'compra_agil')`,
    );
    const { rows } = await asRole(db, "anon", (tx) =>
      tx.query<{ status: string; last_successful_at: string }>("select * from public.get_sync_status()"),
    );
    expect(rows[0]!.status).toBe("success");
    expect(new Date(rows[0]!.last_successful_at).getTime()).toBeLessThan(Date.now() - 4 * 3_600_000);
    await expect(db.query("insert into public.sync_runs (source) values ('otra')")).rejects.toThrow(/sync_runs_source_check/);
  });

  it("anon no lee el cursor de sincronización ni ejecuta la limpieza", async () => {
    await expect(asRole(db, "anon", (tx) => tx.query("select * from public.source_cursors"))).rejects.toThrow(/permission denied/);
    await expect(asRole(db, "anon", (tx) => tx.query("select public.cleanup_compras_agiles(14)"))).rejects.toThrow(/permission denied/);
    const { rows } = await db.query<{ proconfig: string[] | null; prosecdef: boolean }>(
      "select proconfig, prosecdef from pg_proc where proname = 'search_tenders'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.prosecdef).toBe(true);
    expect(rows[0]!.proconfig).toEqual(['search_path=""']);
  });
});
