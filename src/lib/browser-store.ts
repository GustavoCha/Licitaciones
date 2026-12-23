"use client";

import { useSyncExternalStore } from "react";

/**
 * Preferencias guardadas en este navegador (G-1, G-2, G-3), sin cookies de seguimiento. Sin
 * sesión, nada sale del navegador salvo los códigos que se consultan en /seguidas. Con sesión,
 * seguidas, etapas, notas y descartes reflejan la cuenta y cada cambio se envía a ella
 * (`setRemoteSink`); las búsquedas recientes y la última visita siguen siendo sólo locales.
 */

type Listener = () => void;

export const FOLLOW_LIMIT = 100;
const DISCARD_LIMIT = 500;
const SEARCH_LIMIT = 5;

function createJsonStore<T>(key: string, parse: (value: unknown) => T, empty: T) {
  const listeners = new Set<Listener>();
  let cachedRaw: string | null | undefined;
  let cachedValue = empty;

  function read(): T {
    if (typeof window === "undefined") return empty;
    let raw: string | null;
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      return empty;
    }
    if (raw === cachedRaw) return cachedValue;
    cachedRaw = raw;
    try {
      cachedValue = raw ? parse(JSON.parse(raw)) : empty;
    } catch {
      cachedValue = empty;
    }
    return cachedValue;
  }

  function write(value: T) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Modo privado o cuota llena: la acción sólo dura mientras la página esté abierta.
      cachedRaw = JSON.stringify(value);
      cachedValue = value;
    }
    listeners.forEach((listener) => listener());
  }

  function subscribe(listener: Listener) {
    listeners.add(listener);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  }

  return { read, write, subscribe, getServerSnapshot: () => empty };
}

const CODE = /^[A-Z0-9][A-Z0-9-]{2,39}$/;
const EMPTY_CODES: string[] = [];

function codeList(limit: number) {
  return (value: unknown): string[] =>
    Array.isArray(value)
      ? [...new Set(value.filter((item): item is string => typeof item === "string" && CODE.test(item)))].slice(0, limit)
      : EMPTY_CODES;
}

const followedStore = createJsonStore("licitafoco:seguidas", codeList(FOLLOW_LIMIT), EMPTY_CODES);
const discardedStore = createJsonStore("licitafoco:descartadas", codeList(DISCARD_LIMIT), EMPTY_CODES);

export type SavedSearch = { href: string; label: string };
const EMPTY_SEARCHES: SavedSearch[] = [];
const searchesStore = createJsonStore(
  "licitafoco:busquedas",
  (value): SavedSearch[] =>
    Array.isArray(value)
      ? value
          .filter(
            (item): item is SavedSearch =>
              Boolean(item) &&
              typeof item.href === "string" &&
              item.href.startsWith("/?") &&
              item.href.length <= 600 &&
              typeof item.label === "string",
          )
          .slice(0, SEARCH_LIMIT)
      : EMPTY_SEARCHES,
  EMPTY_SEARCHES,
);

/** Etapa de trabajo de cada licitación seguida (tablero de postulación). */
export const STAGES = ["revisar", "preparando", "enviada"] as const;
export type Stage = (typeof STAGES)[number];
export const NOTE_LIMIT = 280;

type CodeMap<T> = Record<string, T>;
const EMPTY_STAGES: CodeMap<Stage> = {};
const EMPTY_NOTES: CodeMap<string> = {};

function codeMap<T>(valid: (value: unknown) => value is T, limit: number) {
  return (value: unknown): CodeMap<T> => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    const entries = Object.entries(value as Record<string, unknown>)
      .filter((entry): entry is [string, T] => CODE.test(entry[0]) && valid(entry[1]))
      .slice(0, limit);
    return Object.fromEntries(entries);
  };
}

const stagesStore = createJsonStore(
  "licitafoco:etapas",
  codeMap((value): value is Stage => STAGES.includes(value as Stage), FOLLOW_LIMIT),
  EMPTY_STAGES,
);
const notesStore = createJsonStore(
  "licitafoco:notas",
  codeMap((value): value is string => typeof value === "string" && value.length <= NOTE_LIMIT, FOLLOW_LIMIT),
  EMPTY_NOTES,
);

/**
 * Con sesión, cada cambio local se envía también a la cuenta. El destino lo fija el cliente de
 * cuenta (`account-client`); sin sesión no hay destino y todo queda sólo en este navegador.
 */
export type RemoteSink = {
  follow(code: string, following: boolean): void;
  update(code: string, change: { stage?: Stage; note?: string }): void;
  discard(code: string, discarded: boolean): void;
  clearDiscarded(): void;
};
let remote: RemoteSink | null = null;

export function setRemoteSink(sink: RemoteSink | null) {
  remote = sink;
}

export type LocalAccountData = {
  follows: Array<{ code: string; stage: Stage; note: string | null }>;
  dismissed: string[];
};

/** Lo guardado en este navegador, en el orden en que se siguió (más reciente primero). */
export function readLocalAccountData(): LocalAccountData {
  const stages = stagesStore.read();
  const notes = notesStore.read();
  return {
    follows: followedStore.read().map((code) => ({ code, stage: stages[code] ?? "revisar", note: notes[code] ?? null })),
    dismissed: discardedStore.read(),
  };
}

/** Reemplaza lo local por el estado de la cuenta (sin reenviarlo a la cuenta). */
export function replaceLocalAccountData(data: LocalAccountData) {
  const follows = data.follows.filter((item) => CODE.test(item.code)).slice(0, FOLLOW_LIMIT);
  followedStore.write(follows.map((item) => item.code));
  stagesStore.write(
    Object.fromEntries(follows.filter((item) => item.stage !== "revisar").map((item) => [item.code, item.stage])),
  );
  notesStore.write(
    Object.fromEntries(follows.filter((item) => item.note).map((item) => [item.code, item.note!.slice(0, NOTE_LIMIT)])),
  );
  discardedStore.write(data.dismissed.filter((code) => CODE.test(code)).slice(0, DISCARD_LIMIT));
}

/** Al cerrar sesión: lo de la cuenta no queda en este navegador. */
export function clearLocalAccountData() {
  replaceLocalAccountData({ follows: [], dismissed: [] });
}

export function useStages(): CodeMap<Stage> {
  return useSyncExternalStore(stagesStore.subscribe, stagesStore.read, stagesStore.getServerSnapshot);
}

export function setStage(code: string, stage: Stage) {
  const current = { ...stagesStore.read() };
  if ((current[code] ?? "revisar") === stage) return;
  if (stage === "revisar") delete current[code];
  else current[code] = stage;
  stagesStore.write(current);
  remote?.update(code, { stage });
}

export function useNotes(): CodeMap<string> {
  return useSyncExternalStore(notesStore.subscribe, notesStore.read, notesStore.getServerSnapshot);
}

export function setNote(code: string, text: string) {
  const current = { ...notesStore.read() };
  const clean = text.slice(0, NOTE_LIMIT);
  if ((current[code] ?? "") === (clean.trim() ? clean : "")) return;
  if (clean.trim()) current[code] = clean;
  else delete current[code];
  notesStore.write(current);
  remote?.update(code, { note: clean.trim() ? clean : "" });
}

function forgetWork(code: string) {
  const stages = stagesStore.read();
  if (code in stages) {
    const next = { ...stages };
    delete next[code];
    stagesStore.write(next);
  }
  const notes = notesStore.read();
  if (code in notes) {
    const next = { ...notes };
    delete next[code];
    notesStore.write(next);
  }
}

export function useFollowed(): string[] {
  return useSyncExternalStore(followedStore.subscribe, followedStore.read, followedStore.getServerSnapshot);
}

/** Sigue o deja de seguir; devuelve `false` si se alcanzó el máximo. */
export function toggleFollowed(code: string): boolean {
  const current = followedStore.read();
  if (current.includes(code)) {
    followedStore.write(current.filter((item) => item !== code));
    forgetWork(code);
    remote?.follow(code, false);
    return true;
  }
  if (current.length >= FOLLOW_LIMIT) return false;
  followedStore.write([code, ...current]);
  remote?.follow(code, true);
  return true;
}

export function useDiscarded(): string[] {
  return useSyncExternalStore(discardedStore.subscribe, discardedStore.read, discardedStore.getServerSnapshot);
}

export function toggleDiscarded(code: string) {
  const current = discardedStore.read();
  const discarded = !current.includes(code);
  discardedStore.write(discarded ? [code, ...current].slice(0, DISCARD_LIMIT) : current.filter((item) => item !== code));
  remote?.discard(code, discarded);
}

export function clearDiscarded() {
  discardedStore.write(EMPTY_CODES);
  remote?.clearDiscarded();
}

export function useRecentSearches(): SavedSearch[] {
  return useSyncExternalStore(searchesStore.subscribe, searchesStore.read, searchesStore.getServerSnapshot);
}

export function rememberSearch(search: SavedSearch) {
  const current = searchesStore.read().filter((item) => item.href !== search.href && item.label !== search.label);
  searchesStore.write([search, ...current].slice(0, SEARCH_LIMIT));
}

export function forgetSearches() {
  searchesStore.write(EMPTY_SEARCHES);
}

const VISIT_KEY = "licitafoco:ultima-visita";
const SESSION_KEY = "licitafoco:visita-anterior";
let previousVisit: string | null | undefined;

/**
 * Fecha de la visita anterior (G-2). Se fija una vez por sesión de navegador, de modo que las
 * novedades siguen marcadas mientras se navega; la próxima sesión compara contra esta visita.
 */
function readPreviousVisit(): string | null {
  if (previousVisit !== undefined) return previousVisit;
  try {
    const session = window.sessionStorage.getItem(SESSION_KEY);
    if (session !== null) {
      previousVisit = session || null;
    } else {
      const stored = window.localStorage.getItem(VISIT_KEY);
      previousVisit = stored && !Number.isNaN(Date.parse(stored)) ? stored : null;
      window.sessionStorage.setItem(SESSION_KEY, previousVisit ?? "");
      window.localStorage.setItem(VISIT_KEY, new Date().toISOString());
    }
  } catch {
    previousVisit = null;
  }
  return previousVisit;
}

const noopSubscribe = () => () => undefined;

export function usePreviousVisit(): string | null {
  return useSyncExternalStore(noopSubscribe, readPreviousVisit, () => null);
}
