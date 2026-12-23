"use client";

import { useSyncExternalStore } from "react";

import { applyAccountOps, type AccountOp, type AccountProviders, type AccountResponse } from "@/lib/account";
import {
  clearLocalAccountData,
  readLocalAccountData,
  replaceLocalAccountData,
  setRemoteSink,
  type RemoteSink,
} from "@/lib/browser-store";

/**
 * Estado de la cuenta en el navegador. Se pide una vez por carga a `/api/cuenta` (el navegador
 * nunca habla con Supabase). Con sesión, la cuenta manda: lo local se reemplaza por lo guardado en
 * la cuenta y cada cambio se envía a ella. La primera vez que una cuenta entra desde este
 * navegador, lo guardado aquí se suma a la cuenta.
 */

export type AccountStatus =
  | { status: "loading" }
  | { status: "disabled" }
  | { status: "error" }
  | { status: "anon"; providers: AccountProviders }
  | { status: "signed"; providers: AccountProviders; email: string | null; unread: number };

const MARKER_KEY = "licitafoco:cuenta";

let state: AccountStatus = { status: "loading" };
let notice: string | null = null;
let started = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function setState(next: AccountStatus) {
  state = next;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const LOADING: AccountStatus = { status: "loading" };

export function useAccount(): AccountStatus {
  return useSyncExternalStore(subscribe, () => state, () => LOADING);
}

export function useAccountNotice(): string | null {
  return useSyncExternalStore(subscribe, () => notice, () => null);
}

export function dismissAccountNotice() {
  notice = null;
  emit();
}

function showNotice(text: string) {
  notice = text;
  emit();
}

function readMarker(): string | null {
  try {
    return window.localStorage.getItem(MARKER_KEY);
  } catch {
    return null;
  }
}

function writeMarker(value: string | null) {
  try {
    if (value) window.localStorage.setItem(MARKER_KEY, value);
    else window.localStorage.removeItem(MARKER_KEY);
  } catch {
    // Modo privado: la importación se repetirá la próxima vez, sin duplicar (la cuenta la ignora).
  }
}

async function send(path: string, method: "POST" | "PATCH" | "DELETE", body?: unknown): Promise<Response> {
  return fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
  });
}

/** Si un cambio no se pudo guardar, lo local vuelve a reflejar la cuenta y se avisa. */
async function pushChange(path: string, method: "POST" | "PATCH", body: unknown) {
  try {
    const response = await send(path, method, body);
    if (response.ok) return;
    if (response.status === 401) {
      showNotice("Tu sesión terminó. Ingresa de nuevo para guardar tus cambios en tu cuenta.");
    } else if (response.status === 409) {
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      showNotice(data.error ?? "Llegaste al máximo permitido.");
    } else {
      showNotice("No pudimos guardar el cambio en tu cuenta. Revisa tu conexión e inténtalo de nuevo.");
    }
  } catch {
    showNotice("No pudimos guardar el cambio en tu cuenta. Revisa tu conexión e inténtalo de nuevo.");
  }
  await loadAccount({ force: true });
}

function pushOp(op: AccountOp): Promise<void> {
  switch (op.type) {
    case "follow":
      return pushChange("/api/cuenta/seguidas", "POST", { code: op.code, following: op.following });
    case "update":
      return pushChange("/api/cuenta/seguidas", "PATCH", { code: op.code, ...op.change });
    case "discard":
      return pushChange("/api/cuenta/descartadas", "POST", { code: op.code, discarded: op.discarded });
    case "clearDiscarded":
      return pushChange("/api/cuenta/descartadas", "POST", { clear: true });
  }
}

function sinkFor(handle: (op: AccountOp) => void): RemoteSink {
  return {
    follow: (code, following) => handle({ type: "follow", code, following }),
    update: (code, change) => handle({ type: "update", code, change }),
    discard: (code, discarded) => handle({ type: "discard", code, discarded }),
    clearDiscarded: () => handle({ type: "clearDiscarded" }),
  };
}

const sink = sinkFor((op) => void pushOp(op));

// Mientras la cuenta carga, los cambios se anotan: al llegar el estado de la cuenta se aplican
// encima y se envían en orden, para que un clic temprano no se pierda.
let pendingOps: AccountOp[] = [];
const recordingSink = sinkFor((op) => pendingOps.push(op));

function dropPending() {
  pendingOps = [];
  setRemoteSink(null);
}

function applySigned(data: Extract<AccountResponse, { user: { key: string } }>) {
  const ops = pendingOps;
  pendingOps = [];
  replaceLocalAccountData(applyAccountOps({ follows: data.follows, dismissed: data.dismissed }, ops));
  writeMarker(data.user.key);
  setRemoteSink(sink);
  setState({ status: "signed", providers: data.providers, email: data.user.email, unread: data.unread });
  if (ops.length) {
    void (async () => {
      for (const op of ops) await pushOp(op);
    })();
  }
}

function importNotice(imported: NonNullable<Extract<AccountResponse, { user: { key: string } }>["imported"]>): string | null {
  const parts: string[] = [];
  if (imported.followsAdded === 1) parts.push("1 seguida");
  else if (imported.followsAdded > 1) parts.push(`${imported.followsAdded} seguidas`);
  if (imported.dismissedAdded === 1) parts.push("1 descartada");
  else if (imported.dismissedAdded > 1) parts.push(`${imported.dismissedAdded} descartadas`);
  if (!parts.length && !imported.followsSkipped) return null;
  const saved = parts.length ? `Guardamos en tu cuenta ${parts.join(" y ")} de este navegador.` : "";
  const skipped = imported.followsSkipped
    ? ` ${imported.followsSkipped === 1 ? "Una seguida no cupo" : `${imported.followsSkipped} seguidas no cupieron`}: el máximo es 100.`
    : "";
  return `${saved}${skipped}`.trim();
}

let inflight: Promise<void> | null = null;

/** Carga (o recarga) el estado de la cuenta. Sin `force`, sólo la primera vez por carga de página. */
export function loadAccount({ force = false }: { force?: boolean } = {}): Promise<void> {
  if (inflight) return inflight;
  if (started && !force) return Promise.resolve();
  started = true;
  setRemoteSink(recordingSink);
  inflight = (async () => {
    try {
      const response = await fetch("/api/cuenta", { credentials: "same-origin", cache: "no-store" });
      if (!response.ok) throw new Error(`cuenta ${response.status}`);
      const data = (await response.json()) as AccountResponse;
      if (!data.enabled) {
        dropPending();
        setState({ status: "disabled" });
        return;
      }
      if (!data.user) {
        dropPending();
        // La sesión terminó fuera de aquí: lo local se conserva y vuelve a sumarse al ingresar.
        writeMarker(null);
        setState({ status: "anon", providers: data.providers });
        return;
      }
      if (readMarker() !== data.user.key) {
        const local = readLocalAccountData();
        if (local.follows.length || local.dismissed.length) {
          const imported = await send("/api/cuenta/importar", "POST", local);
          if (imported.ok) {
            const merged = (await imported.json()) as AccountResponse;
            if (merged.enabled && merged.user) {
              applySigned(merged);
              const text = merged.imported ? importNotice(merged.imported) : null;
              if (text) showNotice(text);
              return;
            }
          }
          showNotice("No pudimos pasar a tu cuenta lo guardado en este navegador. Lo intentaremos en tu próxima visita.");
          dropPending();
          setState({ status: "signed", providers: data.providers, email: data.user.email, unread: data.unread });
          return;
        }
      }
      applySigned(data);
    } catch {
      dropPending();
      setState({ status: "error" });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function setUnread(unread: number) {
  if (state.status === "signed") setState({ ...state, unread });
}

function becomeAnon() {
  const providers = state.status === "signed" || state.status === "anon" ? state.providers : { google: false, email: false };
  setState({ status: "anon", providers });
}

/** Cierra la sesión y borra de este navegador lo que venía de la cuenta. */
export async function signOut(): Promise<boolean> {
  try {
    const response = await send("/auth/salir", "POST");
    if (!response.ok) return false;
  } catch {
    return false;
  }
  setRemoteSink(null);
  clearLocalAccountData();
  writeMarker(null);
  becomeAnon();
  return true;
}

/** Elimina la cuenta; si resulta, también limpia este navegador. */
export async function deleteAccount(): Promise<boolean> {
  try {
    const response = await send("/api/cuenta", "DELETE");
    if (!response.ok) return false;
  } catch {
    return false;
  }
  setRemoteSink(null);
  clearLocalAccountData();
  writeMarker(null);
  becomeAnon();
  return true;
}
