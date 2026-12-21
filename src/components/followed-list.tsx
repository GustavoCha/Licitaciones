"use client";

import { ExternalLink, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { EventBadges } from "@/components/event-badges";
import { FollowButton } from "@/components/tender-actions";
import { FOLLOW_LIMIT, toggleFollowed, useFollowed } from "@/lib/browser-store";
import { closingLabel, closingUrgency, formatDeadline, formatMoney } from "@/lib/time";
import type { Tender } from "@/lib/types";
import { cn } from "@/lib/utils";

type State =
  | { status: "loading" }
  | { status: "ready"; items: Tender[] }
  | { status: "error"; incidentId: string | null };

const URGENCY: Record<string, string> = {
  critical: "bg-red-100 text-red-900",
  warning: "bg-amber-100 text-amber-950",
};

/**
 * Licitaciones seguidas (G-1). Los códigos están sólo en este navegador; se consultan en lote
 * (máximo 100) y se muestran por cierre más próximo. Las que salieron de la ventana de 7 días se
 * listan aparte con enlace a la ficha oficial.
 */
export function FollowedList() {
  const codes = useFollowed();
  const key = [...codes].sort().join(",");
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetch(`/api/seguidas?codigos=${encodeURIComponent(key)}`, { signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as { items?: Tender[]; incidentId?: string | null };
        setState(response.ok ? { status: "ready", items: body.items ?? [] } : { status: "error", incidentId: body.incidentId ?? null });
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setState({ status: "error", incidentId: null });
      });
    return () => controller.abort();
  }, [key]);

  if (!codes.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 px-6 py-14 text-center">
        <Star className="mx-auto size-6 text-slate-400" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold text-slate-950">Todavía no sigues licitaciones</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
          Usa «Seguir» en cualquier resultado o ficha. Se guardan en este navegador, sin cuenta ni correo.
        </p>
        <Link href="/" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline-offset-4 hover:underline">
          Explorar licitaciones
        </Link>
      </div>
    );
  }
  if (state.status === "loading") return <p className="text-sm text-slate-600" role="status">Cargando tus licitaciones seguidas…</p>;
  if (state.status === "error") {
    return (
      <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-950" role="alert">
        No pudimos cargar tus licitaciones seguidas. Intenta nuevamente en unos minutos.
        {state.incidentId ? ` Código de incidente: ${state.incidentId}.` : ""}
      </p>
    );
  }

  const now = new Date();
  const found = new Set(state.items.map((item) => item.externalCode));
  const outside = codes.filter((code) => !found.has(code));
  return (
    <div className="space-y-6">
      <p className="text-sm text-slate-600">
        {codes.length} de {FOLLOW_LIMIT} posibles. Ordenadas por cierre más próximo.
      </p>
      {state.items.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {state.items.map((item) => {
            const urgency = closingUrgency(item.closingAt, now);
            return (
              <li key={item.externalCode} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-5">
                <div className="min-w-0">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-slate-600">{item.externalCode}</span>
                    <span className="text-xs text-slate-600">{item.status}</span>
                    <EventBadges events={item.recentEvents} />
                  </div>
                  <Link
                    href={`/licitaciones/${encodeURIComponent(item.externalCode)}` as `/licitaciones/${string}`}
                    className="font-semibold text-slate-950 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  >
                    {item.title}
                  </Link>
                  <p className="num mt-1 text-sm text-slate-600">
                    Cierre: {formatDeadline(item.closingAt, now)} ·{" "}
                    {formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={cn("rounded px-2 py-0.5 text-xs font-medium", URGENCY[urgency] ?? "bg-slate-100 text-slate-700")}>
                    {closingLabel(item.closingAt, now)}
                  </span>
                  <FollowButton code={item.externalCode} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {outside.length > 0 && (
        <section aria-labelledby="fuera-ventana">
          <h2 id="fuera-ventana" className="text-base font-semibold text-slate-950">
            Fuera de la ventana de 7 días
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            LicitaFoco sólo muestra publicaciones de los últimos 7 días. Revisa estas licitaciones en Mercado Público.
          </p>
          <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
            {outside.map((code) => (
              <li key={code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <a
                  href={`https://buscador.mercadopublico.cl/ficha?code=${encodeURIComponent(code)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 font-mono text-sm text-teal-800 underline-offset-4 hover:underline"
                >
                  {code} <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">(abre Mercado Público en una pestaña nueva)</span>
                </a>
                <button
                  type="button"
                  onClick={() => toggleFollowed(code)}
                  className="inline-flex min-h-11 items-center rounded px-2 text-sm text-slate-700 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  Dejar de seguir
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
