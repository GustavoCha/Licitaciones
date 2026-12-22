"use client";

import { useSyncExternalStore } from "react";

/**
 * Preferencias guardadas sólo en este navegador (G-1, G-2, G-3): sin cuentas, sin cookies de
 * seguimiento y sin enviar nada al servidor salvo los códigos que se consultan en /seguidas.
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

export function useStages(): CodeMap<Stage> {
  return useSyncExternalStore(stagesStore.subscribe, stagesStore.read, stagesStore.getServerSnapshot);
}

export function setStage(code: string, stage: Stage) {
  const current = { ...stagesStore.read() };
  if (stage === "revisar") delete current[code];
  else current[code] = stage;
  stagesStore.write(current);
}

export function useNotes(): CodeMap<string> {
  return useSyncExternalStore(notesStore.subscribe, notesStore.read, notesStore.getServerSnapshot);
}

export function setNote(code: string, text: string) {
  const current = { ...notesStore.read() };
  const clean = text.slice(0, NOTE_LIMIT);
  if (clean.trim()) current[code] = clean;
  else delete current[code];
  notesStore.write(current);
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
    return true;
  }
  if (current.length >= FOLLOW_LIMIT) return false;
  followedStore.write([code, ...current]);
  return true;
}

export function useDiscarded(): string[] {
  return useSyncExternalStore(discardedStore.subscribe, discardedStore.read, discardedStore.getServerSnapshot);
}

export function toggleDiscarded(code: string) {
  const current = discardedStore.read();
  discardedStore.write(current.includes(code) ? current.filter((item) => item !== code) : [code, ...current].slice(0, DISCARD_LIMIT));
}

export function clearDiscarded() {
  discardedStore.write(EMPTY_CODES);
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
