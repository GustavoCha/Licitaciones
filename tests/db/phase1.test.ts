import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { asRole, asService, createDatabase, migrationFiles, tenderPayload } from "./harness";

type IngestResult = { tender_id: string; outcome: "inserted" | "updated" | "unchanged"; events: string[] };

const HOUR = 3_600_000;

async function ingest(tx: Transaction | PGlite, overrides: Record<string, unknown> = {}): Promise<IngestResult> {
  const { rows } = await tx.query<{ r: IngestResult }>("select public.ingest_tender($1::jsonb) as r", [
    JSON.stringify(tenderPayload(overrides)),
  ]);
  return rows[0]!.r;
}

async function events(db: PGlite, code: string) {
  const { rows } = await db.query<{ kind: string; old_value: string | null; new_value: string | null; source: string }>(
    `select e.kind, e.old_value, e.new_value, e.source from public.tender_events e
     join public.tenders t on t.id = e.tender_id where t.external_code = $1 order by e.id`,
    [code],
  );
  return rows;
}

async function expectDenied(promise: Promise<unknown>) {
  await expect(promise).rejects.toThrow(/permission denied/i);
}

const item = (code: string, overrides: Record<string, unknown> = {}) => ({
  external_item_code: code,
  product_code: "76111501",
  category_code: "76111500",
  category_name: "Servicios de limpieza de edificios",
  product_name: `Servicio ${code}`,
  description: "Aseo de oficinas",
  quantity: 12,
  unit_of_measure: "Mes",
  ...overrides,
});

describe("ingesta incremental y eventos (B-4, B-5)", () => {
  let db: PGlite;
  const closing = new Date(Date.now() + 72 * HOUR).toISOString();
  const extended = new Date(Date.now() + 120 * HOUR).toISOString();

  beforeAll(async () => {
    db = await createDatabase();
  });
  afterAll(async () => db.close());

  it("un detalle idéntico no reescribe ítems ni crea eventos", async () => {
    const first = await ingest(db, { external_code: "INC-1", closing_at: closing, items: [item("1"), item("2")] });
    expect(first.outcome).toBe("inserted");
    const before = await db.query<{ id: string; updated_at: string }>(
      "select i.id, i.updated_at::text from public.tender_items i join public.tenders t on t.id = i.tender_id where t.external_code = 'INC-1' order by i.external_item_code",
    );
    const second = await ingest(db, { external_code: "INC-1", closing_at: closing, items: [item("1"), item("2")] });
    expect(second).toMatchObject({ outcome: "unchanged", events: [] });
    const after = await db.query<{ id: string; updated_at: string }>(
      "select i.id, i.updated_at::text from public.tender_items i join public.tenders t on t.id = i.tender_id where t.external_code = 'INC-1' order by i.external_item_code",
    );
    expect(after.rows).toEqual(before.rows);
    expect(await events(db, "INC-1")).toEqual([]);
  });

  it("updated_at sólo avanza cuando cambia el contenido, no el seguimiento", async () => {
    const stamp = async () =>
      (
        await db.query<{ updated_at: string; last_enriched_at: string }>(
          "select updated_at::text, last_enriched_at::text from public.tenders where external_code = 'INC-1'",
        )
      ).rows[0]!;
    const before = await stamp();
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await ingest(db, { external_code: "INC-1", closing_at: closing, items: [item("1"), item("2")] })).outcome).toBe(
      "unchanged",
    );
    const tracked = await stamp();
    expect(tracked.updated_at).toBe(before.updated_at);
    expect(tracked.last_enriched_at).not.toBe(before.last_enriched_at);

    await db.query("update public.tenders set title = title || ' (rectificada)' where external_code = 'INC-1'");
    expect((await stamp()).updated_at).not.toBe(before.updated_at);
    await db.query("update public.tenders set title = replace(title, ' (rectificada)', '') where external_code = 'INC-1'");
  });

  it("detecta plazo extendido, conserva ids de ítems y no duplica eventos", async () => {
    const ids = async () =>
      (
        await db.query<{ code: string; id: string }>(
          "select i.external_item_code as code, i.id from public.tender_items i join public.tenders t on t.id = i.tender_id where t.external_code = 'INC-1' order by 1",
        )
      ).rows;
    const original = await ids();

    const changed = await ingest(db, {
      external_code: "INC-1",
      closing_at: extended,
      detail_hash: "hash-2",
      items: [item("1"), item("2")],
    });
    expect(changed.outcome).toBe("updated");
    expect(changed.events).toEqual(["closing_extended"]);
    expect(await ids()).toEqual(original);

    // Ida y vuelta: el segundo "extendido" con los mismos valores no se registra otra vez.
    await ingest(db, { external_code: "INC-1", closing_at: closing, detail_hash: "hash-3", items: [item("1"), item("2")] });
    const again = await ingest(db, { external_code: "INC-1", closing_at: extended, detail_hash: "hash-4", items: [item("1"), item("2")] });
    expect(again.events).toEqual([]);
    const kinds = (await events(db, "INC-1")).map((event) => event.kind);
    expect(kinds).toEqual(["closing_extended", "closing_changed"]);
    const first = (await events(db, "INC-1"))[0]!;
    expect(first.old_value).toBe(closing.replace(/\.\d{3}Z$/, "Z"));
    expect(first.source).toBe("detail");
  });

  it("registra cambios de estado, adjudicación, monto e ítems", async () => {
    await ingest(db, { external_code: "INC-2", closing_at: closing, items: [item("1"), item("2")] });
    const result = await ingest(db, {
      external_code: "INC-2",
      closing_at: closing,
      detail_hash: "hash-b",
      status: "Adjudicada",
      status_code: 8,
      estimated_amount: 2_000_000,
      items: [item("1", { quantity: 24 })],
    });
    expect(new Set(result.events)).toEqual(new Set(["status_changed", "awarded", "amount_changed", "items_changed"]));
    const rows = await events(db, "INC-2");
    expect(rows.find((event) => event.kind === "amount_changed")).toMatchObject({
      old_value: "1000000.0000 CLP",
      new_value: "2000000.0000 CLP",
    });
    expect(rows.find((event) => event.kind === "items_changed")).toMatchObject({ old_value: "2", new_value: "1" });
    const { rows: items } = await db.query<{ code: string }>(
      "select i.external_item_code as code from public.tender_items i join public.tenders t on t.id = i.tender_id where t.external_code = 'INC-2'",
    );
    expect(items.map((row) => row.code)).toEqual(["1"]);
  });

  it("el primer detalle de un registro base no genera eventos", async () => {
    await asService(db, async (tx) => {
      await tx.query(
        "select public.apply_listing_snapshot($1::jsonb, 'listing', true)",
        [JSON.stringify([{ external_code: "STUB-1", title: "Base", status: "Publicada", status_code: 5, closing_at: closing }])],
      );
    });
    const result = await ingest(db, { external_code: "STUB-1", closing_at: extended });
    expect(result).toMatchObject({ outcome: "inserted", events: [] });
  });

  it("guarda la copia cruda sólo si se envía, fuera del alcance de anon", async () => {
    await ingest(db, { external_code: "RAW-1", raw: { CodigoExterno: "RAW-1", Nombre: "x" } });
    const { rows } = await db.query<{ n: number }>("select count(*)::int as n from private.tender_raw");
    expect(rows[0]?.n).toBe(1);
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select * from private.tender_raw")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select * from public.tender_events")));
  });
});

describe("listados activas y por fecha (B-2, B-3)", () => {
  let db: PGlite;
  const closing = new Date(Date.now() + 72 * HOUR).toISOString();
  const later = new Date(Date.now() + 96 * HOUR).toISOString();

  beforeAll(async () => {
    db = await createDatabase();
    await ingest(db, { external_code: "ACT-1", closing_at: closing });
    await ingest(db, { external_code: "ACT-2", closing_at: closing });
    await db.exec("update public.tenders set next_enrichment_at = null");
  });
  afterAll(async () => db.close());

  async function snapshot(rows: unknown[], source = "activas", insertUnknown = false) {
    const { rows: result } = await db.query<{ r: Record<string, number> }>(
      "select public.apply_listing_snapshot($1::jsonb, $2, $3) as r",
      [JSON.stringify(rows), source, insertUnknown],
    );
    return result[0]!.r;
  }

  it("actualiza sólo lo que cambió, registra el evento y pide un detalle", async () => {
    const result = await snapshot([
      { external_code: "ACT-1", title: "Servicio de aseo industrial", status: "Publicada", status_code: 5, closing_at: later },
      { external_code: "ACT-2", title: "Servicio de aseo industrial", status: "Publicada", status_code: 5, closing_at: closing },
      { external_code: "UNKNOWN-1", title: "Nueva", status: "Publicada", status_code: 5, closing_at: later },
    ]);
    expect(result).toMatchObject({ received: 3, matched: 2, changed: 1, inserted: 0, events: 1 });
    expect((await events(db, "ACT-1")).map((event) => [event.kind, event.source])).toEqual([["closing_extended", "activas"]]);
    const { rows } = await db.query<{ code: string; due: boolean }>(
      "select external_code as code, next_enrichment_at <= now() as due from public.tenders where external_code in ('ACT-1','ACT-2') order by 1",
    );
    expect(rows).toEqual([
      { code: "ACT-1", due: true },
      { code: "ACT-2", due: null },
    ]);
    const unknown = await db.query("select 1 from public.tenders where external_code = 'UNKNOWN-1'");
    expect(unknown.rows).toEqual([]);
  });

  it("los listados por fecha crean registros base para códigos nuevos", async () => {
    const result = await snapshot(
      [{ external_code: "NEW-1", title: "Nueva", status: "Publicada", status_code: 5, closing_at: later }],
      "listing",
      true,
    );
    expect(result.inserted).toBe(1);
    const { rows } = await db.query<{ enrichment_status: string }>(
      "select enrichment_status from public.tenders where external_code = 'NEW-1'",
    );
    expect(rows[0]?.enrichment_status).toBe("pending");
  });

  it("rechaza lotes demasiado grandes y fuentes inválidas", async () => {
    const big = Array.from({ length: 5001 }, (_, index) => ({ external_code: `BIG-${index}` }));
    await expect(snapshot(big)).rejects.toThrow(/5000/);
    await expect(snapshot([], "otra")).rejects.toThrow(/source/);
  });

  it("marca para revisión las publicadas que desaparecen de activas, con protección", async () => {
    const skipped = await db.query<{ r: { skipped: boolean } }>("select public.mark_vanished_tenders(array['ACT-1']) as r");
    expect(skipped.rows[0]?.r.skipped).toBe(true);

    await db.exec("update public.tenders set next_enrichment_at = null, last_enriched_at = now() - interval '10 hours'");
    const active = ["ACT-1", ...Array.from({ length: 60 }, (_, index) => `OTHER-${index}`)];
    const marked = await db.query<{ r: { marked: number; skipped: boolean } }>(
      "select public.mark_vanished_tenders($1::text[], 6) as r",
      [active],
    );
    expect(marked.rows[0]?.r).toMatchObject({ skipped: false, marked: 1 });
    const { rows } = await db.query<{ code: string }>(
      "select external_code as code from public.tenders where next_enrichment_at <= now()",
    );
    expect(rows.map((row) => row.code)).toEqual(["ACT-2"]);
    const stillThere = await db.query("select 1 from public.tenders where external_code = 'ACT-2'");
    expect(stillThere.rows).toHaveLength(1);
  });

  it("anon no puede ejecutar funciones del ETL de listados", async () => {
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.apply_listing_snapshot('[]'::jsonb, 'activas', false)")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.mark_vanished_tenders(array['x'])")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.cleanup_raw_payloads(14)")));
  });
});

describe("búsqueda en español (D-9, D-10, Q-1 a Q-3)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    const base = { items: [] as unknown[], enrichment_status: "partial", description: null };
    await ingest(db, { ...base, external_code: "S-1", title: "Construcción de sede vecinal", description: "Obras menores" });
    await ingest(db, { ...base, external_code: "S-2", title: "Adquisición de computador portátil", organization_code: "8800", organization_name: "Servicio de Salud Ñuble" });
    await ingest(db, { ...base, external_code: "S-3", title: "Servicio de aseo industrial para oficinas", estimated_amount: null, amount_visibility: 0 });
    await ingest(db, { ...base, external_code: "S-4", title: "Aseo de recintos con mantención industrial" });
    await ingest(db, { ...base, external_code: "S-5", title: "Arriendo de maquinaria de aseo" });
    await ingest(db, {
      external_code: "S-6",
      title: "Suministro general",
      description: "Incluye limpieza de vidrios en altura",
      items: [item("1", { product_name: "Detergente biodegradable", description: null, category_name: "Detergentes" })],
    });
    // "Cierran hoy" es hasta la medianoche de Chile: S-7 cierra antes de ella a cualquier hora del día.
    const { rows: midnight } = await db.query<{ ms: number }>(
      "select extract(epoch from ((((now() at time zone 'America/Santiago')::date + 1)::timestamp at time zone 'America/Santiago') - now())) * 1000 as ms",
    );
    await ingest(db, {
      ...base,
      external_code: "S-7",
      title: "Mantención de áreas verdes",
      closing_at: new Date(Date.now() + Math.min(3 * HOUR, Number(midnight[0]!.ms) / 2)).toISOString(),
    });
    await ingest(db, {
      ...base,
      external_code: "S-8",
      title: "Servicio vencido",
      closing_at: new Date(Date.now() - 3 * HOUR).toISOString(),
    });
  });
  afterAll(async () => db.close());

  async function find(q: string, extra = "") {
    return asRole(db, "anon", async (tx) =>
      (
        await tx.query<{ external_code: string; snippet: string | null; matched_fields: string[] | null; rank: number }>(
          `select external_code, snippet, matched_fields, rank from public.search_tenders(p_q => $1, p_sort => 'relevance'${extra})`,
          [q],
        )
      ).rows,
    );
  }

  it("ignora acentos y usa raíces en español", async () => {
    expect((await find("construccion")).map((row) => row.external_code)).toEqual(["S-1"]);
    expect((await find("computadores")).map((row) => row.external_code)).toEqual(["S-2"]);
  });

  it("respeta frases entre comillas y exclusiones", async () => {
    const all = (await find("aseo industrial")).map((row) => row.external_code).sort();
    expect(all).toEqual(["S-3", "S-4"]);
    expect((await find('"aseo industrial"')).map((row) => row.external_code)).toEqual(["S-3"]);
    const excluded = (await find("aseo -arriendo")).map((row) => row.external_code);
    expect(excluded).not.toContain("S-5");
    expect(excluded).toContain("S-3");
  });

  it("busca en ítems y explica por qué aparece", async () => {
    const [row] = await find("detergente");
    expect(row?.external_code).toBe("S-6");
    expect(row?.matched_fields).toEqual(["items"]);
    // El extracto sale del campo que coincidió, con la marca (no de la descripción sin marcas).
    expect(row?.snippet).toMatch(/\u0002detergente\u0003/i);
    const [description] = await find("vidrios");
    expect(description?.snippet).toContain("\u0002vidrios\u0003");
    expect(description?.matched_fields).toEqual(["description"]);
  });

  it("pondera el título sobre la descripción", async () => {
    await ingest(db, { external_code: "S-9", title: "Vidrios templados", items: [], enrichment_status: "partial", description: null });
    const codes = (await find("vidrios")).map((row) => row.external_code);
    expect(codes).toEqual(["S-9", "S-6"]);
  });

  it("filtra por vigencia, monto informado y organismo por código", async () => {
    const codes = async (args: string) =>
      asRole(db, "anon", async (tx) =>
        (await tx.query<{ external_code: string }>(`select external_code from public.search_tenders(${args})`)).rows
          .map((row) => row.external_code)
          .sort(),
      );
    expect(await codes("p_vigencia => 'cierran-hoy'")).toEqual(["S-7"]);
    expect(await codes("p_vigencia => 'abiertas'")).not.toContain("S-8");
    expect(await codes("p_with_amount => true")).not.toContain("S-3");
    expect(await codes("p_organization => '8800'")).toEqual(["S-2"]);
  });

  it("usa el índice GIN para el texto", async () => {
    const plan = await db.transaction(async (tx) => {
      await tx.exec("set local enable_seqscan = off");
      const { rows } = await tx.query<{ "QUERY PLAN": string }>(
        "explain select id from public.tenders where search_document @@ websearch_to_tsquery('public.es_unaccent', 'aseo')",
      );
      return rows.map((row) => row["QUERY PLAN"]).join("\n");
    });
    expect(plan).toContain("tenders_search_idx");
  });
});

describe("API pública acotada (G-1, G-6, UX-4, SEO)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await ingest(db, { external_code: "P-1", organization_name: "Ilustre Municipalidad de Ñuñoa", organization_code: "111", commune: "Ñuñoa", region: "Región Metropolitana de Santiago" });
    await ingest(db, { external_code: "P-2", organization_name: "Municipalidad de Chillán", organization_code: "222", commune: "Chillán", region: "Región de Ñuble" });
    await ingest(db, { external_code: "P-OLD", published_at: new Date(Date.now() - 20 * 24 * HOUR).toISOString() });
    // Volumen representativo para los topes, insertado en bloque.
    await db.exec(`
      insert into public.tenders (external_code, title, status, status_code, published_at, official_url)
      select 'BULK-' || g, 'Licitación masiva ' || g, 'Publicada', 5, now() - interval '1 hour', null
      from generate_series(1, 1100) g;
    `);
  });
  afterAll(async () => db.close());

  it("limita la búsqueda a 50 por página y la exportación a 1.000 filas", async () => {
    const result = await asRole(db, "anon", async (tx) => {
      const search = await tx.query<{ total_count: number }>("select total_count from public.search_tenders(p_page_size => 500)");
      const exported = await tx.query<Record<string, unknown>>("select * from public.export_tenders()");
      return { search: search.rows, exported: exported.rows };
    });
    expect(result.search).toHaveLength(50);
    expect(Number(result.search[0]?.total_count)).toBe(1102);
    expect(result.exported).toHaveLength(1000);
    expect(Object.keys(result.exported[0] ?? {})).not.toContain("detail_hash");
    expect(Object.keys(result.exported[0] ?? {})).not.toContain("description");
  });

  it("devuelve seguidas sólo dentro de la ventana y como máximo 100 códigos", async () => {
    const codes = ["P-1", "P-OLD", ...Array.from({ length: 150 }, (_, index) => `BULK-${index + 1}`)];
    const rows = await asRole(db, "anon", async (tx) =>
      (await tx.query<{ external_code: string }>("select external_code from public.get_tenders_by_codes($1::text[])", [codes])).rows,
    );
    expect(rows.length).toBeLessThanOrEqual(100);
    expect(rows.map((row) => row.external_code)).toContain("P-1");
    expect(rows.map((row) => row.external_code)).not.toContain("P-OLD");
  });

  it("sugiere opciones bajo demanda, sin acentos y con tope", async () => {
    const suggestions = await asRole(db, "anon", async (tx) => {
      const org = await tx.query<{ s: Array<{ value: string; label: string }> }>(
        "select public.get_filter_suggestions('organismo', 'nunoa') as s",
      );
      const communes = await tx.query<{ s: Array<{ value: string }> }>(
        "select public.get_filter_suggestions('comuna', null, 'Región de Ñuble') as s",
      );
      const capped = await tx.query<{ s: unknown[] }>("select public.get_filter_suggestions('organismo', null, null, null, 500) as s");
      const byValue = await tx.query<{ s: Array<{ label: string }> }>(
        "select public.get_filter_suggestions('organismo', null, null, '222') as s",
      );
      return { org: org.rows[0]!.s, communes: communes.rows[0]!.s, capped: capped.rows[0]!.s, byValue: byValue.rows[0]!.s };
    });
    expect(suggestions.org).toEqual([{ value: "111", label: "Ilustre Municipalidad de Ñuñoa", count: 1 }]);
    expect(suggestions.communes.map((option) => option.value)).toEqual(["Chillán"]);
    expect(suggestions.capped.length).toBeLessThanOrEqual(20);
    expect(suggestions.byValue[0]?.label).toBe("Municipalidad de Chillán");
  });

  it("entrega similares abiertas y un sitemap sólo con la ventana", async () => {
    const result = await asRole(db, "anon", async (tx) => {
      const similar = await tx.query<{ external_code: string }>("select external_code from public.get_similar_tenders('P-1', 50)");
      const sitemap = await tx.query<{ external_code: string }>("select external_code from public.get_sitemap_entries()");
      return { similar: similar.rows, sitemap: sitemap.rows };
    });
    expect(result.similar.map((row) => row.external_code)).toEqual(["P-2"]);
    expect(result.sitemap.map((row) => row.external_code)).not.toContain("P-OLD");
  });

  it("el detalle incluye fechas clave, condiciones y cambios sin datos internos", async () => {
    await ingest(db, {
      external_code: "P-1",
      detail_hash: "hash-x",
      closing_at: new Date(Date.now() + 200 * HOUR).toISOString(),
      key_dates: { questionsEnd: "2026-12-23T21:00:00.000Z" },
      conditions: { paymentModality: 1, buyingUnit: "Dirección de Administración" },
      organization_name: "Ilustre Municipalidad de Ñuñoa",
      organization_code: "111",
    });
    const detail = await asRole(db, "anon", async (tx) =>
      (await tx.query<{ d: Record<string, unknown> }>("select public.get_tender_detail('P-1') as d")).rows[0]!.d,
    );
    expect(detail.key_dates).toEqual({ questionsEnd: "2026-12-23T21:00:00.000Z" });
    expect(detail.conditions).toMatchObject({ paymentModality: 1 });
    expect((detail.events as Array<{ kind: string }>).map((event) => event.kind)).toEqual(["closing_extended"]);
    expect(JSON.stringify(detail)).not.toMatch(/detail_hash|enrichment_attempts|last_enrichment_error/);
  });

  it("anon no puede llamar al núcleo privado de búsqueda", async () => {
    await expect(
      asRole(db, "anon", (tx) =>
        tx.query(
          "select * from private.tender_search(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,'recent',1,5000,5000)",
        ),
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});

describe("orden de migraciones", () => {
  it("las migraciones nuevas van después de las aplicadas", () => {
    const files = migrationFiles();
    expect(files.slice(-11)).toEqual([
      "202612210001_phase0_security_and_data_quality.sql",
      "202612210002_change_detection.sql",
      "202612210003_search_and_public_api.sql",
      "202612210004_tender_updated_at.sql",
      "202612210005_search_snippet_source.sql",
      "202612210006_search_facets.sql",
      "202612220007_compra_agil.sql",
      "202612220008_broader_search.sql",
      "202612220009_search_query_once.sql",
      "202612230010_accounts.sql",
      "202612230011_notification_cron.sql",
    ]);
  });
});
