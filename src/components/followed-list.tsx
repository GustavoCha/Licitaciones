"use client";

import { CalendarPlus, ExternalLink, NotebookPen, Star } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { useSavedWhere } from "@/components/account-nav";
import { EventBadges } from "@/components/event-badges";
import { FollowButton } from "@/components/tender-actions";
import {
  FOLLOW_LIMIT,
  NOTE_LIMIT,
  setNote,
  setStage,
  STAGES,
  toggleFollowed,
  useFollowed,
  useNotes,
  useStages,
  type Stage,
} from "@/lib/browser-store";
import { regionShortName } from "@/lib/glossary";
import { closingCountdown, closingUrgency, deadlineParts, formatMoney, type ClosingUrgency } from "@/lib/time";
import type { Tender } from "@/lib/types";
import { cn } from "@/lib/utils";

type State =
  | { status: "loading" }
  | { status: "ready"; items: Tender[] }
  | { status: "error"; incidentId: string | null };

export const STAGE_LABELS: Record<Stage, string> = {
  revisar: "Por revisar",
  preparando: "Preparando oferta",
  enviada: "Oferta enviada",
};

const STAGE_HELP: Record<Stage, string> = {
  revisar: "Decide si vale la pena postular.",
  preparando: "Reúne antecedentes antes del cierre.",
  enviada: "Revisa aclaraciones y espera la adjudicación.",
};

const EDGE: Record<ClosingUrgency, string> = {
  critical: "border-due",
  warning: "border-soon",
  normal: "border-rule",
  closed: "border-rule",
  unknown: "border-rule",
};
const COUNTDOWN: Record<ClosingUrgency, string> = {
  critical: "text-due",
  warning: "text-soon",
  normal: "text-ink-2",
  closed: "text-ink-3",
  unknown: "text-ink-3",
};

/** Primero los plazos vigentes (el más próximo arriba), luego sin fecha y al final los vencidos. */
function byClosing(a: Tender, b: Tender, now: Date): number {
  const rank = (item: Tender): [group: number, time: number] => {
    if (!item.closingAt) return [1, 0];
    const time = new Date(item.closingAt).getTime();
    return time > now.getTime() ? [0, time] : [2, -time];
  };
  const [groupA, timeA] = rank(a);
  const [groupB, timeB] = rank(b);
  return groupA - groupB || timeA - timeB;
}

/** Texto bajo el título: dónde se guarda la lista, según haya sesión. */
export function FollowedIntro() {
  const { signed, canSignIn } = useSavedWhere();
  return (
    <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink-2">
      Ordénalas por etapa, anota lo pendiente y lleva sus plazos a tu calendario.{" "}
      {signed ? (
        <>
          Se guardan en tu cuenta y te <Link href="/avisos" className="font-medium text-stamp underline-offset-4 hover:underline">avisamos</Link>{" "}
          cuando cambie su plazo o su estado.
        </>
      ) : canSignIn ? (
        <>
          Sin cuenta se guardan sólo en este navegador.{" "}
          <Link href="/ingresar?volver=/seguidas" className="font-medium text-stamp underline-offset-4 hover:underline">
            Ingresa
          </Link>{" "}
          para tenerlas en cualquier equipo y recibir avisos de sus cambios.
        </>
      ) : (
        "Se guardan sólo en este navegador."
      )}
    </p>
  );
}

function NoteField({ code, note }: { code: string; note: string | undefined }) {
  const [draft, setDraft] = useState(note ?? "");
  const where = useSavedWhere().text;
  const id = `nota-${code}`;
  return (
    <details className="group mt-2" open={Boolean(note)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded text-xs font-medium text-ink-2 hover:text-ink lg:min-h-7 [&::-webkit-details-marker]:hidden">
        <NotebookPen className="size-3.5" aria-hidden="true" />
        {note ? "Nota" : "Agregar nota"}
      </summary>
      <label htmlFor={id} className="sr-only">
        Nota para {code}
      </label>
      <textarea
        id={id}
        value={draft}
        maxLength={NOTE_LIMIT}
        rows={2}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => setNote(code, draft)}
        placeholder="Ej. pedir boleta de garantía, visita el martes"
        className="mt-1 w-full resize-y rounded-md border border-rule bg-white px-2.5 py-2 text-sm text-ink placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-stamp"
      />
      <p className="num text-right text-[11px] text-ink-3">
        {draft.length}/{NOTE_LIMIT}. Se guarda al salir del campo, {where}.
      </p>
    </details>
  );
}

function FollowedCard({ item, stage, note, now }: { item: Tender; stage: Stage; note: string | undefined; now: Date }) {
  const urgency = closingUrgency(item.closingAt, now);
  const parts = deadlineParts(item.closingAt);
  const selectId = `etapa-${item.externalCode}`;
  return (
    <li className={cn("rounded-lg border border-rule border-l-[3px] bg-white p-3.5", EDGE[urgency])} data-urgency={urgency}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs text-ink-2">
          {parts ? (
            <span className="num">
              Cierra {parts.weekday} {parts.day} {parts.month}, {parts.time} h
            </span>
          ) : (
            "Sin fecha de cierre"
          )}
          <span className={cn("ml-2 font-semibold", COUNTDOWN[urgency])}>{closingCountdown(item.closingAt, now)}</span>
        </p>
        <span className="num shrink-0 text-xs text-ink-3">{item.externalCode}</span>
      </div>
      <Link
        href={`/licitaciones/${encodeURIComponent(item.externalCode)}` as `/licitaciones/${string}`}
        className="mt-1.5 block font-semibold leading-snug text-ink hover:text-stamp hover:underline"
      >
        {item.title}
      </Link>
      <p className="mt-1 text-xs text-ink-2">
        {item.organizationName ?? "Organismo no informado"}
        {item.region && <span className="text-ink-3">, {regionShortName(item.region)}</span>}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
        <span className="num text-sm font-semibold text-ink">{formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}</span>
        {item.statusCode !== 5 && <span className="rounded bg-paper px-1.5 py-0.5 text-xs text-ink-2">{item.status}</span>}
        <EventBadges events={item.recentEvents} />
      </div>
      <NoteField code={item.externalCode} note={note} />
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-rule-soft pt-2">
        <div className="flex items-center gap-2">
          <label htmlFor={selectId} className="text-xs text-ink-2">
            Etapa
          </label>
          <select
            id={selectId}
            value={stage}
            onChange={(event) => setStage(item.externalCode, event.target.value as Stage)}
            className="h-11 rounded-md border border-rule bg-white px-2 text-sm text-ink hover:border-ink-3 lg:h-8"
          >
            {STAGES.map((value) => (
              <option key={value} value={value}>
                {STAGE_LABELS[value]}
              </option>
            ))}
          </select>
        </div>
        <FollowButton code={item.externalCode} />
      </div>
    </li>
  );
}

/**
 * Licitaciones seguidas (G-1) como tablero de postulación: cada una en su etapa (por revisar,
 * preparando oferta, oferta enviada), ordenadas por cierre. Códigos, etapas y notas viven en el
 * navegador y, con sesión, se reflejan desde la cuenta; los datos se consultan en lote (máximo
 * 100). Las que salieron de la ventana de 7 días se listan aparte con enlace a la ficha oficial.
 */
export function FollowedList() {
  const { signed } = useSavedWhere();
  const codes = useFollowed();
  const stages = useStages();
  const notes = useNotes();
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
      <div className="rounded-lg border border-dashed border-rule bg-white px-6 py-14 text-center">
        <Star className="mx-auto size-6 text-ink-3" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold text-ink">Todavía no sigues licitaciones</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-2">
          Usa «Seguir» en cualquier resultado o ficha. Acá las ordenas por etapa, anotas pendientes y exportas sus cierres a tu
          calendario. {signed ? "Se guardan en tu cuenta." : "Sin cuenta se guardan sólo en este navegador."}
        </p>
        <Link href="/" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-stamp underline-offset-4 hover:underline">
          Explorar licitaciones
        </Link>
      </div>
    );
  }
  if (state.status === "loading") return <p className="text-sm text-ink-2" role="status">Cargando tus licitaciones seguidas…</p>;
  if (state.status === "error") {
    return (
      <p className="rounded-lg border border-due/30 bg-due-tint p-4 text-sm text-ink" role="alert">
        No pudimos cargar tus licitaciones seguidas. Intenta nuevamente en unos minutos.
        {state.incidentId ? ` Código de incidente: ${state.incidentId}.` : ""}
      </p>
    );
  }

  const now = new Date();
  const found = new Set(state.items.map((item) => item.externalCode));
  const outside = codes.filter((code) => !found.has(code));
  const columns = STAGES.map((stage) => ({
    stage,
    items: state.items.filter((item) => (stages[item.externalCode] ?? "revisar") === stage).sort((a, b) => byClosing(a, b, now)),
  }));
  const calendarHref = `/api/seguidas/calendario?codigos=${encodeURIComponent(state.items.map((item) => item.externalCode).join(","))}`;
  const closingSoon = state.items.filter((item) => {
    const urgency = closingUrgency(item.closingAt, now);
    return urgency === "critical" || urgency === "warning";
  }).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          <span className="num font-semibold text-ink">{codes.length}</span> de {FOLLOW_LIMIT} posibles.
          {closingSoon > 0 && (
            <>
              {" "}
              <span className="num font-semibold text-due">{closingSoon}</span> cierran en menos de 3 días.
            </>
          )}
        </p>
        {state.items.length > 0 && (
          <a
            href={calendarHref}
            download
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-rule bg-white px-3 text-sm font-medium text-ink hover:border-ink-3"
          >
            <CalendarPlus className="size-4" aria-hidden="true" />
            Agregar todos los plazos a mi calendario
          </a>
        )}
      </div>

      {state.items.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-3">
          {columns.map((column) => (
            <section key={column.stage} aria-labelledby={`etapa-${column.stage}`} className="min-w-0 rounded-lg bg-rule-soft/70 p-2.5">
              <div className="px-1 pb-2.5 pt-1">
                <h2 id={`etapa-${column.stage}`} className="flex items-baseline justify-between gap-2 text-sm font-semibold text-ink">
                  {STAGE_LABELS[column.stage]}
                  <span className="num font-normal text-ink-2">{column.items.length}</span>
                </h2>
                <p className="mt-0.5 text-xs text-ink-2">{STAGE_HELP[column.stage]}</p>
              </div>
              {column.items.length ? (
                <ul className="space-y-2.5">
                  {column.items.map((item) => (
                    <FollowedCard key={item.externalCode} item={item} stage={column.stage} note={notes[item.externalCode]} now={now} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-md border border-dashed border-rule px-3 py-6 text-center text-xs text-ink-2">
                  Cambia la etapa de una licitación para moverla aquí.
                </p>
              )}
            </section>
          ))}
        </div>
      )}

      {outside.length > 0 && (
        <section aria-labelledby="fuera-ventana">
          <h2 id="fuera-ventana" className="text-base font-semibold text-ink">
            Fuera de la ventana de 7 días
          </h2>
          <p className="mt-1 text-sm text-ink-2">
            LicitaFoco sólo muestra publicaciones de los últimos 7 días. Revisa estas licitaciones en Mercado Público.
          </p>
          <ul className="mt-3 divide-y divide-rule rounded-lg border border-rule bg-white">
            {outside.map((code) => (
              <li key={code} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
                <a
                  href={`https://buscador.mercadopublico.cl/ficha?code=${encodeURIComponent(code)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="num inline-flex min-h-11 items-center gap-1.5 text-sm text-stamp underline-offset-4 hover:underline"
                >
                  {code} <ExternalLink className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">(abre Mercado Público en una pestaña nueva)</span>
                </a>
                <button
                  type="button"
                  onClick={() => toggleFollowed(code)}
                  className="inline-flex min-h-11 items-center rounded px-2 text-sm text-ink-2 hover:text-ink"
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
