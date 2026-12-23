import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { PGlite, type Transaction } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";

/**
 * Base de datos PostgreSQL embebida (PGlite, sin Docker) que emula lo que Supabase entrega
 * antes de la primera migración: roles `anon`, `authenticated` y `service_role`, el esquema
 * `extensions`, los privilegios por defecto del proyecto en la nube (todo objeto nuevo de
 * `public` queda concedido a los roles de la API salvo que la migración lo revoque) y lo mínimo
 * de Supabase Auth: `auth.users` y `auth.uid()`, que lee el `sub` del JWT como hace PostgREST.
 */
export const SUPABASE_BOOTSTRAP = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;
  create schema if not exists extensions;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema extensions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  create schema if not exists auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    )::uuid
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`;

const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort();
}

export async function createDatabase(options: { upTo?: string } = {}): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(SUPABASE_BOOTSTRAP);
  for (const file of migrationFiles()) {
    if (options.upTo && file > options.upTo) break;
    await applyMigration(db, file);
  }
  return db;
}

export async function applyMigration(db: PGlite, file: string): Promise<void> {
  const sql = readFileSync(path.join(MIGRATIONS_DIR, file), "utf8");
  try {
    await db.exec(sql);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`La migración ${file} falló: ${message}`);
  }
}

export type Role = "anon" | "authenticated" | "service_role";

/** Ejecuta `fn` con el rol indicado, como hace PostgREST, y revierte todo al terminar. */
export async function asRole<T>(db: PGlite, role: Role, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  let result: T | undefined;
  const rollback = new Error("rollback");
  try {
    await db.transaction(async (tx) => {
      await tx.exec(`set local role ${role}`);
      result = await fn(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result as T;
}

/** Ejecuta `fn` como una persona con sesión (`sub` = `userId`), con RLS, y revierte al terminar. */
export async function asUser<T>(db: PGlite, userId: string, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  let result: T | undefined;
  const rollback = new Error("rollback");
  try {
    await db.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: userId, role: "authenticated" })]);
      await tx.exec("set local role authenticated");
      result = await fn(tx);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  return result as T;
}

/** Ejecuta `fn` como rol del ETL y confirma los cambios. */
export async function asService<T>(db: PGlite, fn: (tx: Transaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec("set local role service_role");
    return fn(tx);
  });
}

/** Detalle normalizado mínimo, con la forma que produce `normalizeDetail`. */
export function tenderPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    external_code: "1000-1-LE26",
    title: "Servicio de aseo industrial",
    description: "Contratación de servicio de limpieza",
    status: "Publicada",
    status_code: 5,
    tender_type: "LE",
    organization_code: "7000",
    organization_name: "Municipalidad de Prueba",
    region: "Región de Valparaíso",
    commune: "Valparaíso",
    published_at: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    closing_at: new Date(Date.now() + 72 * 3_600_000).toISOString(),
    estimated_amount: 1_000_000,
    amount_visibility: 1,
    currency: "CLP",
    official_url:
      "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=1000-1-LE26",
    enrichment_status: "complete",
    detail_hash: "hash-1",
    items: [
      {
        external_item_code: "1",
        product_code: "76111501",
        category_code: "76111500",
        category_name: "Servicios de limpieza de edificios",
        product_name: "Servicio de aseo",
        description: "Aseo de oficinas",
        quantity: 12,
        unit_of_measure: "Mes",
      },
    ],
    ...overrides,
  };
}
