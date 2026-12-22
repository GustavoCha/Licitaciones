import type { Route } from "next";
import Link from "next/link";

import { EventBadges } from "@/components/event-badges";
import { MatchReason, Snippet } from "@/components/snippet";
import { DiscardableCard, NewSinceVisitBadge, TenderRowActions } from "@/components/tender-actions";
import { Badge } from "@/components/ui/badge";
import { regionShortName, statusTone, type StatusTone } from "@/lib/glossary";
import { kindCopy } from "@/lib/mechanism";
import {
  closingCountdown,
  closingLabel,
  closingUrgency,
  deadlineParts,
  formatDate,
  formatDeadline,
  formatMoney,
  type ClosingUrgency,
} from "@/lib/time";
import type { Tender } from "@/lib/types";
import { cn } from "@/lib/utils";

const STATUS_CLASS: Record<StatusTone, string> = {
  open: "bg-open-tint text-open",
  alert: "bg-due-tint text-due",
  neutral: "bg-paper text-ink-2 ring-1 ring-inset ring-rule",
};

/** L-2: rojo < 24 h, ámbar < 72 h, neutro si cerró o no informa. Siempre con texto. */
const URGENCY_BADGE: Record<ClosingUrgency, string> = {
  critical: "bg-due-tint text-due",
  warning: "bg-soon-tint text-soon",
  normal: "bg-paper text-ink-2 ring-1 ring-inset ring-rule",
  closed: "bg-paper text-ink-3 ring-1 ring-inset ring-rule",
  unknown: "bg-paper text-ink-3 ring-1 ring-inset ring-rule",
};

/** Borde y texto del bloque de plazo de cada fila. */
const URGENCY_EDGE: Record<ClosingUrgency, { edge: string; text: string; day: string }> = {
  critical: { edge: "border-due", text: "text-due", day: "text-ink" },
  warning: { edge: "border-soon", text: "text-soon", day: "text-ink" },
  normal: { edge: "border-rule", text: "text-ink-2", day: "text-ink" },
  closed: { edge: "border-rule", text: "text-ink-3", day: "text-ink-3" },
  unknown: { edge: "border-rule", text: "text-ink-3", day: "text-ink-3" },
};

export function StatusBadge({ statusCode, status }: { statusCode: number | null; status: string }) {
  return <Badge className={STATUS_CLASS[statusTone(statusCode)]}>{status}</Badge>;
}

export function ClosingBadge({ closingAt, now }: { closingAt: string | null; now: Date }) {
  const urgency = closingUrgency(closingAt, now);
  return (
    <Badge className={URGENCY_BADGE[urgency]} data-urgency={urgency}>
      {closingLabel(closingAt, now)}
    </Badge>
  );
}

export function tenderPath(code: string): Route {
  return `/licitaciones/${encodeURIComponent(code)}` as Route;
}

/**
 * Bloque de plazo (el primer dato de cada fila): día del cierre en cifras condensadas, mes y hora
 * de Chile, y una cuenta regresiva en texto. El color sólo refuerza la urgencia.
 */
export function DeadlineBlock({ closingAt, now, size = "md" }: { closingAt: string | null; now: Date; size?: "md" | "lg" }) {
  const urgency = closingUrgency(closingAt, now);
  const parts = deadlineParts(closingAt);
  const tone = URGENCY_EDGE[urgency];
  return (
    <div data-urgency={urgency} className={cn("border-l-[3px] pl-2.5", tone.edge)}>
      <p className="sr-only">Cierre: {formatDeadline(closingAt, now)}.</p>
      {parts ? (
        <div aria-hidden="true">
          <p className="text-xs leading-4 text-ink-2">{parts.weekday}</p>
          <p className={cn("cond num font-extrabold leading-none tracking-[-0.01em]", size === "lg" ? "text-[44px]" : "text-[32px]", tone.day)}>
            {parts.day}
          </p>
          <p className="num mt-0.5 text-xs leading-4 text-ink-2">
            {parts.month} {parts.time}
          </p>
        </div>
      ) : (
        <p className="text-xs leading-4 text-ink-3" aria-hidden="true">
          Sin fecha
        </p>
      )}
      <p className={cn("mt-1 text-xs font-semibold leading-4", tone.text)}>{closingCountdown(closingAt, now)}</p>
    </div>
  );
}

function enrichmentNote(tender: Tender, now: Date): string | null {
  const status = tender.enrichmentStatus;
  if (status === "complete") return null;
  if (status === "abandoned") return "Detalle no disponible desde la fuente";
  if (kindCopy(tender.externalCode).agil) {
    // Sólo las compras ágiles abiertas se completan con sus productos (cuota de la API).
    const open = tender.statusCode === 5 && tender.closingAt !== null && new Date(tender.closingAt) > now;
    return open ? "Productos pendientes de actualización" : null;
  }
  return "Detalle pendiente de actualización";
}

/** Distintivo del mecanismo y del tipo, con el mismo trazo neutro (no es un estado). */
export function KindBadge({ tender }: { tender: Pick<Tender, "externalCode" | "tenderType"> }) {
  if (kindCopy(tender.externalCode).agil) {
    return <span className="rounded border border-ink/30 px-1 font-semibold text-ink">Compra Ágil</span>;
  }
  if (!tender.tenderType) return null;
  return (
    <span className="rounded border border-rule px-1 font-semibold text-ink-2" title={`Tipo ${tender.tenderType}`}>
      {tender.tenderType}
    </span>
  );
}

function TenderRow({ tender, now }: { tender: Tender; now: Date }) {
  const place = [tender.commune, tender.region ? regionShortName(tender.region) : null].filter(Boolean).join(", ");
  const note = enrichmentNote(tender, now);
  const kind = kindCopy(tender.externalCode);
  const path = tenderPath(tender.externalCode);
  return (
    <article className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-4 px-4 py-4 hover:bg-[#fafbfc] sm:grid-cols-[5.5rem_minmax(0,1fr)_12.5rem] sm:gap-x-5 sm:px-5">
      <DeadlineBlock closingAt={tender.closingAt} now={now} />

      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
          <span className="num">{tender.externalCode}</span>
          <KindBadge tender={tender} />
          {tender.rubrics.length ? (
            <ul className="contents" aria-label="Áreas de negocio">
              {tender.rubrics.slice(0, 2).map((rubric) => (
                <li key={rubric.slug} className="rounded bg-paper px-1.5 py-px">
                  {rubric.name}
                </li>
              ))}
            </ul>
          ) : tender.enrichmentStatus === "complete" ? (
            <span className="text-soon">Sin área asignada</span>
          ) : null}
          {tender.statusCode !== 5 && <StatusBadge statusCode={tender.statusCode} status={tender.status} />}
          <NewSinceVisitBadge firstSeenAt={tender.firstSeenAt} />
          <EventBadges events={tender.recentEvents} />
        </div>
        <h3 className="balance mt-1 text-[17px] font-semibold leading-[1.3] text-ink">
          <Link href={path} className="rounded-sm hover:text-stamp hover:underline hover:decoration-1 hover:underline-offset-2">
            {tender.title}
          </Link>
        </h3>
        <p className="mt-1 text-sm text-ink-2">
          {tender.organizationName ?? "Organismo no informado"}
          {place && <span className="text-ink-3">, {place}</span>}
        </p>
        {tender.snippet && <Snippet text={tender.snippet} />}
        <MatchReason fields={tender.matchedFields} />
        {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
        <p className="sr-only">Publicada el {formatDate(tender.publishedAt)}.</p>
      </div>

      <div className="col-start-2 mt-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-1 sm:col-start-3 sm:row-start-1 sm:mt-0 sm:flex-col sm:items-end sm:justify-between">
        <div className="sm:text-right">
          <p className="text-xs text-ink-3">{kind.amount}</p>
          <p className={cn("num mt-0.5 font-semibold", tender.estimatedAmount === null ? "text-sm text-ink-2" : "text-base text-ink")}>
            {formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)}
          </p>
        </div>
        <div className="-mr-2">
          <TenderRowActions code={tender.externalCode} title={tender.title} path={path} />
        </div>
      </div>
    </article>
  );
}

export function TenderList({ items, now = new Date() }: { items: Tender[]; now?: Date }) {
  return (
    <div className="divide-y divide-rule border-y border-rule bg-white sm:rounded-lg sm:border">
      {items.map((item) => (
        <DiscardableCard key={item.id} code={item.externalCode} title={item.title}>
          <TenderRow tender={item} now={now} />
        </DiscardableCard>
      ))}
    </div>
  );
}
