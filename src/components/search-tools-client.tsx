"use client";

import { Check, Clock, Copy, Sparkles } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useEffect, useState } from "react";

import { forgetSearches, rememberSearch, usePreviousVisit, useRecentSearches, type SavedSearch } from "@/lib/browser-store";
import { formatDateTime } from "@/lib/time";

export function CopyLinkButton({ className }: { className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      <span role="status">{copied ? "Enlace copiado" : "Copiar enlace de esta búsqueda"}</span>
    </button>
  );
}

/** Últimas 5 búsquedas de este navegador (UX-3). Se guardan sólo localmente. */
export function RecentSearches({ current }: { current: SavedSearch | null }) {
  const searches = useRecentSearches();
  useEffect(() => {
    if (current) rememberSearch(current);
  }, [current]);
  // Una etiqueta por búsqueda: dos URL con la misma etiqueta (otra página, otro orden) se ven iguales.
  const seen = new Set(current ? [current.label] : []);
  const others = searches.filter((item) => {
    if (item.href === current?.href || seen.has(item.label)) return false;
    seen.add(item.label);
    return true;
  });
  if (!others.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5 text-ink-2">
        <Clock className="size-4" aria-hidden="true" />
        Búsquedas recientes
      </span>
      <ul className="flex flex-wrap gap-1.5">
        {others.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href as Route}
              className="inline-flex min-h-11 max-w-[16rem] items-center truncate rounded px-1.5 font-medium text-stamp underline-offset-4 hover:underline lg:min-h-8"
            >
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={forgetSearches}
        className="inline-flex min-h-11 items-center rounded px-1.5 text-xs text-ink-2 hover:text-ink hover:underline lg:min-h-8"
      >
        Borrar historial
      </button>
    </div>
  );
}

/**
 * Enlace a "novedades desde tu última visita" (G-2). Sólo aparece si la visita anterior cae
 * dentro de la ventana pública; si no, todo lo visible ya es nuevo para la persona.
 */
export function LastVisitLink({ baseHref, windowStart }: { baseHref: string; windowStart: string }) {
  const previous = usePreviousVisit();
  if (!previous || previous < windowStart) return null;
  const rounded = new Date(previous);
  rounded.setUTCSeconds(0, 0);
  const separator = baseHref.includes("?") ? "&" : "?";
  const href = `${baseHref}${separator}desde=${encodeURIComponent(rounded.toISOString())}`;
  return (
    <p className="flex items-center gap-2 text-sm text-ink">
      <Sparkles className="size-4 text-stamp" aria-hidden="true" />
      <Link
        href={href as Route}
        className="inline-flex min-h-11 items-center font-semibold text-stamp underline-offset-4 hover:underline lg:min-h-8"
      >
        Ver lo nuevo desde tu última visita ({formatDateTime(previous)})
      </Link>
    </p>
  );
}
