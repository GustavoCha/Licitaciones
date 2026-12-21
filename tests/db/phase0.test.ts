import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { applyMigration, asRole, asService, createDatabase, migrationFiles, tenderPayload } from "./harness";

async function ingest(tx: Transaction, overrides: Record<string, unknown> = {}) {
  await tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload(overrides))]);
}

async function expectDenied(promise: Promise<unknown>) {
  await expect(promise).rejects.toThrow(/permission denied/i);
}

const HOUR = 3_600_000;

describe("migraciones", () => {
  it("se aplican desde una instalación limpia", async () => {
    const db = await createDatabase();
    const { rows } = await db.query<{ count: number }>(
      "select count(*)::int as count from pg_proc where proname = 'acquire_sync_lock'",
    );
    expect(rows[0]?.count).toBe(1);
    await db.close();
  });

  it("se aplican sobre un esquema existente con datos y corrigen montos cero", async () => {
    const files = migrationFiles();
    const legacy = files.filter((file) => file < "202612210001");
    const db = await createDatabase({ upTo: legacy.at(-1) });
    await db.query("select public.ingest_tender($1::jsonb)", [
      JSON.stringify({ ...tenderPayload({ estimated_amount: 0 }), amount_visibility: undefined }),
    ]);
    for (const file of files.filter((name) => name >= "202612210001")) await applyMigration(db, file);
    const { rows } = await db.query<{ estimated_amount: string | null; title: string }>(
      "select estimated_amount, title from public.tenders",
    );
    expect(rows).toEqual([{ estimated_amount: null, title: "Servicio de aseo industrial" }]);
    await db.close();
  });
});

describe("seguridad del rol anónimo (S-1)", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await asService(db, async (tx) => {
      await ingest(tx);
      await ingest(tx, {
        external_code: "OLD-1-LE26",
        published_at: new Date(Date.now() - 9 * 24 * HOUR).toISOString(),
      });
      await tx.query(
        "insert into public.sync_runs (status, finished_at, error_message) values ('success', now(), 'detalle interno secreto')",
      );
    });
  });
  afterAll(async () => db.close());

  it("no puede leer tablas directamente, ni siquiera columnas públicas", async () => {
    for (const table of [
      "tenders",
      "tender_items",
      "tender_categories",
      "tender_rubrics",
      "categories",
      "rubrics",
      "rubric_unspsc_rules",
      "sync_runs",
    ]) {
      await expectDenied(asRole(db, "anon", (tx) => tx.query(`select * from public.${table} limit 1`)));
      await expectDenied(asRole(db, "authenticated", (tx) => tx.query(`select * from public.${table} limit 1`)));
    }
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select external_code from public.tenders")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select * from private.sync_lock")));
  });

  it("no puede escribir ni ejecutar funciones del ETL", async () => {
    await expectDenied(
      asRole(db, "anon", (tx) => tx.query("insert into public.tenders (external_code, title) values ('X-1-L126', 'x')")),
    );
    await expectDenied(asRole(db, "anon", (tx) => tx.query("update public.tenders set title = 'x'")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("delete from public.tenders")));
    await expectDenied(
      asRole(db, "anon", (tx) => tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload())])),
    );
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.cleanup_old_tenders(30, 14)")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.acquire_sync_lock('x', 60)")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.close_orphan_sync_runs(45)")));
    await expectDenied(
      asRole(db, "anon", (tx) => tx.query("select public.refresh_tender_rubrics(gen_random_uuid())")),
    );
  });

  it("sólo ve la ventana pública por RPC y sin columnas internas", async () => {
    const rows = await asRole(db, "anon", async (tx) => {
      const result = await tx.query<Record<string, unknown>>(
        `select * from public.search_tenders(p_sort => 'recent', p_page => 1, p_page_size => 50)`,
      );
      return result.rows;
    });
    expect(rows.map((row) => row.external_code)).toEqual(["1000-1-LE26"]);
    const columns = Object.keys(rows[0] ?? {});
    for (const internal of [
      "detail_hash",
      "enrichment_attempts",
      "last_enrichment_error",
      "next_enrichment_at",
      "description",
      "search_document",
    ]) {
      expect(columns).not.toContain(internal);
    }
  });

  it("no puede saltarse la ventana pidiendo fechas antiguas ni por el detalle", async () => {
    const old = await asRole(db, "anon", async (tx) => {
      const search = await tx.query<{ external_code: string }>(
        `select external_code from public.search_tenders(p_code => 'OLD', p_published_from => '2000-01-01',
          p_published_to => '2100-01-01', p_sort => 'recent', p_page => 1, p_page_size => 50)`,
      );
      const detail = await tx.query<{ d: unknown }>("select public.get_tender_detail('OLD-1-LE26') as d");
      return { search: search.rows, detail: detail.rows[0]?.d };
    });
    expect(old.search).toEqual([]);
    expect(old.detail).toBeNull();
  });

  it("el estado de sincronización no expone errores internos", async () => {
    const rows = await asRole(db, "anon", async (tx) => (await tx.query<Record<string, unknown>>("select * from public.get_sync_status()")).rows);
    expect(rows[0]?.status).toBe("success");
    expect(JSON.stringify(rows)).not.toContain("secreto");
  });

  it("las funciones SECURITY DEFINER fijan search_path vacío", async () => {
    const { rows } = await db.query<{ proname: string; config: string[] | null }>(
      `select p.proname, p.proconfig as config from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.prosecdef`,
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row.config, row.proname).toContain('search_path=""');
  });

  it("ningún objeto público nuevo queda concedido por defecto a anon", async () => {
    await db.exec("create table public.tmp_default_grant (id int)");
    const { rows } = await db.query<{ allowed: boolean }>(
      "select has_table_privilege('anon', 'public.tmp_default_grant', 'select') as allowed",
    );
    expect(rows[0]?.allowed).toBe(false);
    await db.exec("drop table public.tmp_default_grant");
  });
});

describe("ventana pública exacta de 7 días calendario (America/Santiago)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDatabase();
  });
  afterAll(async () => db.close());

  it("incluye la medianoche de hace 6 días y excluye el instante anterior", async () => {
    await asService(db, async (tx) => {
      const { rows } = await tx.query<{ start: string }>("select public.public_window_start()::text as start");
      const start = new Date(rows[0]!.start);
      await ingest(tx, { external_code: "EDGE-IN-LE26", published_at: start.toISOString() });
      await ingest(tx, { external_code: "EDGE-OUT-LE26", published_at: new Date(start.getTime() - 1000).toISOString() });
    });
    const codes = await asRole(db, "anon", async (tx) =>
      (
        await tx.query<{ external_code: string }>(
          `select external_code from public.search_tenders(p_code => 'EDGE', p_sort => 'recent', p_page => 1, p_page_size => 50)`,
        )
      ).rows.map((row) => row.external_code),
    );
    expect(codes).toEqual(["EDGE-IN-LE26"]);
  });

  it("la ventana empieza a medianoche de Chile, también con horario de verano", async () => {
    const { rows } = await db.query<{ local: string }>(
      `select to_char(timezone('America/Santiago', public.public_window_start('2026-12-21T02:30:00Z')), 'YYYY-MM-DD HH24:MI') as local`,
    );
    // 02:30 UTC del 21-dic es 23:30 del 20-dic en Chile (UTC-3): la ventana parte el 14-dic.
    expect(rows[0]?.local).toBe("2026-12-14 00:00");
  });
});

describe("búsqueda pública (F-2, D-11, D-12)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDatabase();
    const now = Date.now();
    await asService(db, async (tx) => {
      await ingest(tx, { external_code: "A-CLOSED", closing_at: new Date(now - 4 * HOUR).toISOString() });
      await ingest(tx, { external_code: "B-SOON", closing_at: new Date(now + 5 * HOUR).toISOString() });
      await ingest(tx, { external_code: "C-LATER", closing_at: new Date(now + 50 * HOUR).toISOString() });
      await ingest(tx, { external_code: "D-NULL", closing_at: null });
      await ingest(tx, { external_code: "E-UF", currency: "CLF", estimated_amount: 5000 });
    });
  });
  afterAll(async () => db.close());

  async function search(args: { sort?: string; min?: number; currency?: string } = {}) {
    return asRole(db, "anon", async (tx) =>
      (
        await tx.query<{ external_code: string }>(
          `select external_code from public.search_tenders(p_min_amount => $1, p_currency => $2, p_sort => $3,
            p_page => 1, p_page_size => 50)`,
          [args.min ?? null, args.currency ?? null, args.sort ?? "recent"],
        )
      ).rows.map((row) => row.external_code),
    );
  }

  it("ordena 'próximas a cerrar' con plazos vigentes primero y vencidos al final", async () => {
    const codes = await search({ sort: "closing" });
    expect(codes.slice(0, 2)).toEqual(["B-SOON", "C-LATER"]);
    expect(codes.at(-1)).toBe("A-CLOSED");
    expect(codes.indexOf("D-NULL")).toBeLessThan(codes.indexOf("A-CLOSED"));
  });

  it("compara montos sólo dentro de una moneda (CLP por defecto)", async () => {
    expect(await search({ min: 1000 })).not.toContain("E-UF");
    expect(await search({ min: 1000, currency: "CLF" })).toEqual(["E-UF"]);
  });
});

describe("calidad de datos de ingesta (D-3, D-4, D-5)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDatabase();
  });
  afterAll(async () => db.close());

  it("guarda montos no positivos como NULL y la visibilidad oficial", async () => {
    await asService(db, async (tx) => ingest(tx, { external_code: "ZERO-1", estimated_amount: 0, amount_visibility: 1 }));
    const { rows } = await db.query<{ estimated_amount: string | null; amount_visibility: number }>(
      "select estimated_amount, amount_visibility from public.tenders where external_code = 'ZERO-1'",
    );
    expect(rows[0]).toEqual({ estimated_amount: null, amount_visibility: 1 });
  });

  it("no reemplaza un nombre UNSPSC real con un texto de relleno", async () => {
    await asService(db, async (tx) => {
      await ingest(tx, { external_code: "CAT-1" });
      await ingest(tx, {
        external_code: "CAT-2",
        items: [{ external_item_code: "1", category_code: "76111500", category_name: null, product_name: "Aseo" }],
      });
    });
    const { rows } = await db.query<{ name: string }>("select name from public.categories where unspsc_code = '76111500'");
    expect(rows[0]?.name).toBe("Servicios de limpieza de edificios");
  });

  it("limpia stubs sin FechaPublicacion antiguos y conserva los recientes", async () => {
    await asService(db, async (tx) => {
      await tx.query(
        `insert into public.tenders (external_code, title, enrichment_status, created_at)
         values ('STUB-OLD', 'Stub', 'abandoned', now() - interval '20 days'),
                ('STUB-NEW', 'Stub', 'pending', now() - interval '1 day')`,
      );
      await tx.query("select public.cleanup_old_tenders(30, 14)");
    });
    const { rows } = await db.query<{ external_code: string }>(
      "select external_code from public.tenders where external_code like 'STUB-%'",
    );
    expect(rows.map((row) => row.external_code)).toEqual(["STUB-NEW"]);
  });
});

describe("candado de sincronización (D-2)", () => {
  let db: PGlite;
  beforeAll(async () => {
    db = await createDatabase();
  });
  afterAll(async () => db.close());

  it("impide dos ejecuciones simultáneas y se libera al terminar o al expirar", async () => {
    const take = async (holder: string) =>
      asService(db, async (tx) => (await tx.query<{ ok: boolean }>("select public.acquire_sync_lock($1, 60) as ok", [holder])).rows[0]?.ok);
    expect(await take("gha-1")).toBe(true);
    expect(await take("local-2")).toBe(false);
    expect(await take("gha-1")).toBe(true);
    await asService(db, (tx) => tx.query("select public.release_sync_lock('gha-1')"));
    expect(await take("local-2")).toBe(true);
    await db.exec("update private.sync_lock set expires_at = now() - interval '1 second'");
    expect(await take("gha-3")).toBe(true);
  });

  it("cierra ejecuciones huérfanas que quedaron en 'running'", async () => {
    await db.exec("insert into public.sync_runs (status, started_at) values ('running', now() - interval '2 hours')");
    const closed = await asService(db, async (tx) => (await tx.query<{ n: number }>("select public.close_orphan_sync_runs(45) as n")).rows[0]?.n);
    expect(closed).toBe(1);
  });
});
