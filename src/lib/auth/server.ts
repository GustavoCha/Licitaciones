import { createHash } from "node:crypto";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { reportDataError } from "@/lib/data";
import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";

/**
 * Sesión de cuenta en el servidor (Supabase Auth con cookies). El navegador nunca habla con
 * Supabase: inicia sesión y lee su cuenta sólo a través de las rutas de este mismo sitio, y las
 * cookies de sesión son `httpOnly`. Las consultas usan la clave pública más el JWT de la persona,
 * así que RLS decide qué filas ve cada una.
 */

export function accountsEnabled(env = getEnv()): boolean {
  return env.DEMO_MODE !== "true" && hasPublicDatabaseConfig(env);
}

export async function createAuthClient(): Promise<SupabaseClient | null> {
  const env = getEnv();
  if (!accountsEnabled(env)) return null;
  const store = await cookies();
  const secure = process.env.NODE_ENV === "production";
  return createServerClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, secure, sameSite: "lax", path: "/" },
    cookies: {
      getAll: () => store.getAll().map(({ name, value }) => ({ name, value })),
      setAll: (list) => {
        for (const { name, value, options } of list) {
          store.set(name, value, {
            path: options.path ?? "/",
            maxAge: options.maxAge,
            expires: options.expires,
            sameSite: "lax",
            httpOnly: true,
            secure,
          });
        }
      },
    },
    global: { headers: { "x-client-info": "licitafoco-account" } },
  });
}

export type SessionUser = { id: string; email: string | null };

/** Persona con sesión válida (el JWT se verifica y, si venció, se renueva) o `null`. */
export async function currentUser(client: SupabaseClient): Promise<SessionUser | null> {
  const { data, error } = await client.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  return { id: data.claims.sub, email };
}

/** Marca estable y no reversible de la cuenta, para que el navegador sepa si cambió de persona. */
export function accountKey(userId: string): string {
  return createHash("sha256").update(`licitafoco:${userId}`).digest("hex").slice(0, 16);
}

export type AuthProviders = { google: boolean; email: boolean };
let providersCache: { at: number; value: AuthProviders } | null = null;

/** Métodos de ingreso habilitados en Supabase Auth (caché de 10 minutos). */
export async function authProviders(): Promise<AuthProviders> {
  if (providersCache && Date.now() - providersCache.at < 600_000) return providersCache.value;
  const env = getEnv();
  const fallback: AuthProviders = { google: false, email: false };
  if (!accountsEnabled(env)) return fallback;
  try {
    const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    if (!response.ok) throw new Error(`auth/v1/settings respondió ${response.status}`);
    const body = (await response.json()) as { external?: Record<string, unknown>; disable_signup?: boolean };
    const value = { google: body.external?.google === true, email: body.external?.email === true };
    providersCache = { at: Date.now(), value };
    return value;
  } catch (error) {
    reportDataError("auth_providers", error);
    return fallback;
  }
}

/**
 * Las rutas que cambian datos sólo aceptan solicitudes del mismo sitio (CSRF). Las cookies ya son
 * `SameSite=Lax`; esto además rechaza formularios o `fetch` desde otros orígenes.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  try {
    return Boolean(host) && new URL(origin).host === host;
  } catch {
    return false;
  }
}

const PRIVATE = { "Cache-Control": "private, no-store" };

export function privateJson(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, { ...init, headers: { ...PRIVATE, ...init.headers } });
}

/** Ruta interna a la que volver después de ingresar: sólo rutas propias, nunca otro sitio. */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/seguidas";
  if (value.startsWith("/auth/") || value.startsWith("/api/")) return "/seguidas";
  return value.slice(0, 300);
}

export const RETURN_COOKIE = "lf-volver";

/**
 * Origen público de la solicitud, tal como lo escribió el navegador (Vercel lo entrega en
 * `x-forwarded-host`). `request.url` no sirve: `next start` lo reescribe como `localhost`, y la
 * dirección de vuelta debe coincidir con la lista permitida en Supabase Auth.
 */
export function requestOrigin(request: Request): string {
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? url.protocol.replace(":", "");
  if (!host || !/^[a-z0-9.-]+(:\d+)?$/i.test(host) || !/^https?$/.test(proto)) return url.origin;
  return `${proto}://${host}`;
}
