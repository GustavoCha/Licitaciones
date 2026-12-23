import type { PGlite, Transaction } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { asRole, asService, asUser, createDatabase, tenderPayload } from "./harness";

const HOUR = 3_600_000;
const ANA = "00000000-0000-4000-8000-00000000000a";
const BEA = "00000000-0000-4000-8000-00000000000b";

type Notification = { user_id: string; external_code: string; kind: string; old_value: string | null; new_value: string | null };

async function ingest(tx: Transaction | PGlite, overrides: Record<string, unknown> = {}) {
  await tx.query("select public.ingest_tender($1::jsonb)", [JSON.stringify(tenderPayload(overrides))]);
}

async function follow(db: PGlite, user: string, code: string, extra: { stage?: string; createdAt?: Date } = {}) {
  await db.query("insert into public.follows (user_id, external_code, stage, created_at) values ($1, $2, $3, $4)", [
    user,
    code,
    extra.stage ?? "revisar",
    (extra.createdAt ?? new Date(Date.now() - 72 * HOUR)).toISOString(),
  ]);
}

async function notifications(db: PGlite, code: string): Promise<Notification[]> {
  const { rows } = await db.query<Notification>(
    "select user_id::text, external_code, kind, old_value, new_value from public.notifications where external_code = $1 order by id",
    [code],
  );
  return rows;
}

async function expectDenied(promise: Promise<unknown>) {
  await expect(promise).rejects.toThrow(/permission denied|row-level security/i);
}

describe("cuentas: acceso sólo del dueño", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id, email) values ($1, 'ana@example.com'), ($2, 'bea@example.com')", [ANA, BEA]);
    await follow(db, ANA, "RLS-1");
    await db.query("insert into public.dismissals (user_id, external_code) values ($1, 'RLS-2')", [ANA]);
    await db.query(
      "insert into public.notifications (user_id, external_code, kind, new_value) values ($1, 'RLS-1', 'status_changed', 'Adjudicada')",
      [ANA],
    );
  });
  afterAll(async () => db.close());

  it("cada persona ve sólo lo suyo", async () => {
    const own = await asUser(db, ANA, (tx) => tx.query<{ external_code: string }>("select external_code from public.follows"));
    expect(own.rows.map((row) => row.external_code)).toEqual(["RLS-1"]);
    const other = await asUser(db, BEA, async (tx) => ({
      follows: (await tx.query("select * from public.follows")).rows.length,
      dismissals: (await tx.query("select * from public.dismissals")).rows.length,
      notifications: (await tx.query("select * from public.notifications")).rows.length,
    }));
    expect(other).toEqual({ follows: 0, dismissals: 0, notifications: 0 });
  });

  it("anon no lee ni escribe nada de las cuentas", async () => {
    for (const table of ["follows", "dismissals", "notifications"]) {
      await expectDenied(asRole(db, "anon", (tx) => tx.query(`select * from public.${table}`)));
    }
    await expectDenied(asRole(db, "anon", (tx) => tx.query("insert into public.follows (user_id, external_code) values ($1, 'X-1')", [ANA])));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.import_account_state('[]'::jsonb, '{}')")));
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.delete_my_account()")));
  });

  it("una seguida nueva queda a nombre de quien la crea y no se puede crear a nombre de otra persona", async () => {
    const created = await asUser(db, BEA, async (tx) => {
      await tx.query("insert into public.follows (external_code) values ('OWN-1')");
      return (await tx.query<{ user_id: string }>("select user_id::text from public.follows where external_code = 'OWN-1'")).rows[0];
    });
    expect(created?.user_id).toBe(BEA);
    await expectDenied(asUser(db, BEA, (tx) => tx.query("insert into public.follows (user_id, external_code) values ($1, 'OWN-2')", [ANA])));
  });

  it("los avisos los crea el sistema: la persona sólo marca como leído o borra", async () => {
    await expectDenied(
      asUser(db, ANA, (tx) => tx.query("insert into public.notifications (user_id, external_code, kind) values ($1, 'X-1', 'closing_soon')", [ANA])),
    );
    await expectDenied(asUser(db, ANA, (tx) => tx.query("update public.notifications set new_value = 'Otro'")));
    const marked = await asUser(db, ANA, (tx) =>
      tx.query("update public.notifications set read_at = now() where read_at is null returning id"),
    );
    expect(marked.rows).toHaveLength(1);
    const foreign = await asUser(db, BEA, (tx) => tx.query("update public.notifications set read_at = now() returning id"));
    expect(foreign.rows).toHaveLength(0);
  });

  it("la etapa y la nota se editan; el código y el dueño no", async () => {
    const updated = await asUser(db, ANA, (tx) =>
      tx.query<{ stage: string; note: string }>(
        "update public.follows set stage = 'preparando', note = 'pedir garantía' where external_code = 'RLS-1' returning stage, note",
      ),
    );
    expect(updated.rows[0]).toEqual({ stage: "preparando", note: "pedir garantía" });
    await expectDenied(asUser(db, ANA, (tx) => tx.query("update public.follows set external_code = 'OTRO-1'")));
    await expectDenied(asUser(db, ANA, (tx) => tx.query("update public.follows set user_id = $1", [BEA])));
    await expect(asUser(db, ANA, (tx) => tx.query("update public.follows set stage = 'ganada'"))).rejects.toThrow(/check constraint/i);
  });
});

describe("cuentas: máximos", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id) values ($1)", [ANA]);
    await db.query(
      "insert into public.follows (user_id, external_code) select $1, 'LIM-' || g from generate_series(1, 100) g",
      [ANA],
    );
  });
  afterAll(async () => db.close());

  it("no admite la seguida número 101, pero repetir una existente no falla", async () => {
    await expect(asUser(db, ANA, (tx) => tx.query("insert into public.follows (external_code) values ('LIM-101')"))).rejects.toThrow(
      /máximo de 100/,
    );
    const repeated = await asUser(db, ANA, (tx) =>
      tx.query("insert into public.follows (external_code) values ('LIM-1') on conflict do nothing returning 1"),
    );
    expect(repeated.rows).toHaveLength(0);
  });
});

describe("avisos desde los cambios detectados", () => {
  let db: PGlite;
  const closing = new Date(Date.now() + 72 * HOUR).toISOString();
  // Los eventos guardan la hora al segundo.
  const extended = new Date(Math.floor((Date.now() + 120 * HOUR) / 1000) * 1000).toISOString();

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id) values ($1), ($2)", [ANA, BEA]);
    await ingest(db, { external_code: "EV-1", closing_at: closing });
    await follow(db, ANA, "EV-1");
  });
  afterAll(async () => db.close());

  it("una ampliación de plazo avisa sólo a quien la sigue", async () => {
    await asService(db, (tx) => ingest(tx, { external_code: "EV-1", closing_at: extended, detail_hash: "h-2" }));
    const rows = await notifications(db, "EV-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: ANA, kind: "closing_extended" });
    expect(new Date(rows[0]!.new_value!).toISOString()).toBe(extended);
  });

  it("los estados de trámite no avisan; la adjudicación avisa una sola vez", async () => {
    await asService(db, (tx) => ingest(tx, { external_code: "EV-1", closing_at: extended, detail_hash: "h-3", status: "Cerrada", status_code: 6 }));
    expect((await notifications(db, "EV-1")).map((row) => row.kind)).toEqual(["closing_extended"]);
    await asService(db, (tx) => ingest(tx, { external_code: "EV-1", closing_at: extended, detail_hash: "h-4", status: "Adjudicada", status_code: 8 }));
    const rows = await notifications(db, "EV-1");
    expect(rows.map((row) => [row.kind, row.old_value, row.new_value])).toEqual([
      ["closing_extended", expect.any(String), expect.any(String)],
      ["status_changed", "Cerrada", "Adjudicada"],
    ]);
  });
});

describe("recordatorios de cierre", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id) values ($1), ($2)", [ANA, BEA]);
    await ingest(db, { external_code: "REM-1", closing_at: new Date(Date.now() + 20 * HOUR).toISOString() });
    await ingest(db, { external_code: "REM-2", closing_at: new Date(Date.now() + 40 * HOUR).toISOString() });
    await ingest(db, { external_code: "REM-3", closing_at: new Date(Date.now() + 200 * HOUR).toISOString() });
    await follow(db, ANA, "REM-1");
    await follow(db, ANA, "REM-2");
    await follow(db, ANA, "REM-3");
    // Bea la siguió cuando ya faltaban menos de 24 h: no necesita el recordatorio de ese tramo.
    await follow(db, BEA, "REM-1", { createdAt: new Date(Date.now() - HOUR) });
    // Con la oferta enviada ya no hace falta recordar el cierre.
    await follow(db, BEA, "REM-2", { stage: "enviada" });
  });
  afterAll(async () => db.close());

  it("avisa por tramo una sola vez y respeta la etapa y el momento en que se empezó a seguir", async () => {
    const first = await asService(db, (tx) => tx.query<{ r: { reminders: number } }>("select public.refresh_notifications() as r"));
    expect(first.rows[0]!.r.reminders).toBe(2);
    expect((await notifications(db, "REM-1")).map((row) => [row.user_id, row.old_value])).toEqual([[ANA, "24"]]);
    expect((await notifications(db, "REM-2")).map((row) => [row.user_id, row.old_value])).toEqual([[ANA, "48"]]);
    expect(await notifications(db, "REM-3")).toEqual([]);
    const second = await asService(db, (tx) => tx.query<{ r: { reminders: number } }>("select public.refresh_notifications() as r"));
    expect(second.rows[0]!.r.reminders).toBe(0);
  });

  it("sólo el ETL la ejecuta", async () => {
    await expectDenied(asRole(db, "anon", (tx) => tx.query("select public.refresh_notifications()")));
    await expectDenied(asUser(db, ANA, (tx) => tx.query("select public.refresh_notifications()")));
  });
});

describe("retención y revisión de seguidas", () => {
  let db: PGlite;
  const old = new Date(Date.now() - 40 * 24 * HOUR).toISOString();
  const closed = new Date(Date.now() - 30 * 24 * HOUR).toISOString();

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id) values ($1)", [ANA]);
    await ingest(db, { external_code: "OLD-1", published_at: old, closing_at: closed, status: "Cerrada", status_code: 6 });
    await ingest(db, { external_code: "OLD-2", published_at: old, closing_at: closed, status: "Cerrada", status_code: 6 });
    await ingest(db, { external_code: "OLD-3", published_at: old, closing_at: closed, status: "Adjudicada", status_code: 8 });
    await follow(db, ANA, "OLD-1");
    await follow(db, ANA, "OLD-3");
  });
  afterAll(async () => db.close());

  it("pide revisar sólo las seguidas cerradas sin estado final", async () => {
    await db.query("update public.tenders set last_enriched_at = now() - interval '2 days'");
    const { rows } = await asService(db, (tx) =>
      tx.query<{ code: string }>("select public.followed_codes_to_recheck(24, 100) as code"),
    );
    expect(rows.map((row) => row.code)).toEqual(["OLD-1"]);
    await db.query("update public.tenders set last_enriched_at = now() where external_code = 'OLD-1'");
    const again = await asService(db, (tx) => tx.query("select public.followed_codes_to_recheck(24, 100)"));
    expect(again.rows).toHaveLength(0);
    await expectDenied(asUser(db, ANA, (tx) => tx.query("select public.followed_codes_to_recheck(24, 100)")));
  });

  it("la limpieza por antigüedad no borra lo que alguien sigue", async () => {
    await asService(db, (tx) => tx.query("select public.cleanup_old_tenders(30, 14)"));
    const { rows } = await db.query<{ external_code: string }>("select external_code from public.tenders order by 1");
    expect(rows.map((row) => row.external_code)).toEqual(["OLD-1", "OLD-3"]);
  });

  it("la limpieza de Compra Ágil tampoco", async () => {
    await ingest(db, { external_code: "1000-1-COT26", published_at: old, closing_at: closed });
    const mechanism = await db.query<{ mechanism: string }>("select mechanism from public.tenders where external_code = '1000-1-COT26'");
    expect(mechanism.rows[0]?.mechanism).toBe("compra_agil");
    await follow(db, ANA, "1000-1-COT26");
    await asService(db, (tx) => tx.query("select public.cleanup_compras_agiles(10)"));
    expect((await db.query("select 1 from public.tenders where external_code = '1000-1-COT26'")).rows).toHaveLength(1);
    await db.query("delete from public.follows where external_code = '1000-1-COT26'");
    await asService(db, (tx) => tx.query("select public.cleanup_compras_agiles(10)"));
    expect((await db.query("select 1 from public.tenders where external_code = '1000-1-COT26'")).rows).toHaveLength(0);
  });
});

describe("importar desde el navegador y eliminar la cuenta", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await createDatabase();
    await db.query("insert into auth.users (id) values ($1), ($2)", [ANA, BEA]);
    await db.query("insert into public.follows (user_id, external_code, stage, note) values ($1, 'IMP-1', 'enviada', 'de la cuenta')", [ANA]);
    await db.query(
      "insert into public.follows (user_id, external_code) select $1, 'FULL-' || g from generate_series(1, 99) g",
      [BEA],
    );
  });
  afterAll(async () => db.close());

  it("agrega lo nuevo, respeta lo que ya está en la cuenta e ignora códigos inválidos", async () => {
    const result = await asUser(db, ANA, async (tx) => {
      const { rows } = await tx.query<{ r: Record<string, number> }>("select public.import_account_state($1::jsonb, $2) as r", [
        JSON.stringify([
          { code: "IMP-1", stage: "revisar", note: "del navegador" },
          { code: "IMP-2", stage: "preparando", note: "nota local" },
          { code: "IMP-2", stage: "enviada" },
          { code: "minúsculas-no" },
          { code: "IMP-3", stage: "inventada" },
        ]),
        ["DESC-1", "DESC-1", "x"],
      ]);
      const follows = await tx.query<{ external_code: string; stage: string; note: string | null }>(
        "select external_code, stage, note from public.follows order by 1",
      );
      const dismissed = await tx.query<{ external_code: string }>("select external_code from public.dismissals");
      return { summary: rows[0]!.r, follows: follows.rows, dismissed: dismissed.rows.map((row) => row.external_code) };
    });
    expect(result.summary).toEqual({ follows_added: 2, follows_skipped: 0, dismissed_added: 1 });
    expect(result.follows).toEqual([
      { external_code: "IMP-1", stage: "enviada", note: "de la cuenta" },
      { external_code: "IMP-2", stage: "preparando", note: "nota local" },
      { external_code: "IMP-3", stage: "revisar", note: null },
    ]);
    expect(result.dismissed).toEqual(["DESC-1"]);
  });

  it("informa lo que no cupo", async () => {
    const result = await asUser(db, BEA, (tx) =>
      tx.query<{ r: Record<string, number> }>("select public.import_account_state($1::jsonb, '{}') as r", [
        JSON.stringify([{ code: "NEW-1" }, { code: "NEW-2" }, { code: "NEW-3" }]),
      ]),
    );
    expect(result.rows[0]!.r).toEqual({ follows_added: 1, follows_skipped: 2, dismissed_added: 0 });
  });

  it("eliminar la cuenta borra seguidas, descartes y avisos de esa persona y de nadie más", async () => {
    await db.query("insert into public.notifications (user_id, external_code, kind) values ($1, 'IMP-1', 'closing_soon')", [ANA]);
    await db.query("insert into public.dismissals (user_id, external_code) values ($1, 'DESC-9')", [ANA]);
    await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: ANA, role: "authenticated" })]);
      await tx.exec("set local role authenticated");
      await tx.query("select public.delete_my_account()");
    });
    const counts = await db.query<{ users: number; follows: number; dismissals: number; notifications: number; bea: number }>(
      `select (select count(*)::int from auth.users where id = $1) users,
              (select count(*)::int from public.follows where user_id = $1) follows,
              (select count(*)::int from public.dismissals where user_id = $1) dismissals,
              (select count(*)::int from public.notifications where user_id = $1) notifications,
              (select count(*)::int from public.follows where user_id = $2) bea`,
      [ANA, BEA],
    );
    expect(counts.rows[0]).toEqual({ users: 0, follows: 0, dismissals: 0, notifications: 0, bea: 99 });
  });
});
