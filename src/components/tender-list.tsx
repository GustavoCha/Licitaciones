import { Building2, CalendarClock, MapPin } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { EventBadges } from "@/components/event-badges";
import { MatchReason, Snippet } from "@/components/snippet";
import { DiscardableCard, NewSinceVisitBadge, TenderRowActions } from "@/components/tender-actions";
import { Badge } from "@/components/ui/badge";
import { statusTone, tenderTypeShort, type StatusTone } from "@/lib/glossary";
import { closingLabel, closingUrgency, formatDate, formatDeadline, formatMoney, type ClosingUrgency } from "@/lib/time";
import type { Tender } from "@/lib/types";

const STATUS_CLASS: Record<StatusTone, string> = {
  open: "bg-emerald-100 text-emerald-950",
  alert: "bg-red-50 text-red-900 ring-1 ring-inset ring-red-200",
  neutral: "bg-slate-100 text-slate-700",
};

/** L-2: rojo < 24 h, ámbar < 72 h, neutro si cerró o no informa. Siempre con texto. */
const URGENCY_CLASS: Record<ClosingUrgency, string> = {
  critical: "bg-red-100 text-red-900",
  warning: "bg-amber-100 text-amber-950",
  normal: "bg-slate-100 text-slate-800",
  closed: "bg-slate-100 text-slate-600",
  unknown: "bg-slate-100 text-slate-600",
};

export function StatusBadge({ statusCode, status }: { statusCode: number | null; status: string }) {
  return <Badge className={STATUS_CLASS[statusTone(statusCode)]}>{status}</Badge>;
}

export function ClosingBadge({ closingAt, now }: { closingAt: string | null; now: Date }) {
  const urgency = closingUrgency(closingAt, now);
  return (
    <Badge className={URGENCY_CLASS[urgency]} data-urgency={urgency}>
      {closingLabel(closingAt, now)}
    </Badge>
  );
}

function enrichmentNote(status: Tender["enrichmentStatus"]): string | null {
  if (status === "complete") return null;
  if (status === "abandoned") return "Detalle no disponible desde la fuente";
  return "Detalle pendiente de actualización";
}

export function tenderPath(code: string): Route {
  return `/licitaciones/${encodeURIComponent(code)}` as Route;
}

function TenderCard({ tender, now }: { tender: Tender; now: Date }) {
  const location = [tender.commune, tender.region].filter(Boolean).join(", ");
  const rubrics = tender.rubrics.length ? tender.rubrics : [{ slug: "sin-clasificar", name: "Sin clasificar" }];
  const typeLabel = tenderTypeShort(tender.tenderType);
  const note = enrichmentNote(tender.enrichmentStatus);
  const isOpen = tender.statusCode === 5;
  return (
    <article className="grid gap-4 px-4 py-5 sm:px-5 md:grid-cols-[minmax(0,1fr)_200px] md:gap-6">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <StatusBadge statusCode={tender.statusCode} status={tender.status} />
          <span className="font-mono text-xs text-slate-600">{tender.externalCode}</span>
          {tender.tenderType && (
            <span className="text-xs text-slate-600">
              {tender.tenderType}
              {typeLabel ? ` · ${typeLabel}` : ""}
            </span>
          )}
          <NewSinceVisitBadge firstSeenAt={tender.firstSeenAt} />
          <EventBadges events={tender.recentEvents} />
        </div>
        <h3 className="balance text-lg font-semibold leading-6 tracking-[-0.01em] text-slate-950">
          <Link
            href={tenderPath(tender.externalCode)}
            className="rounded hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            {tender.title}
          </Link>
        </h3>
        {tender.snippet && <Snippet text={tender.snippet} />}
        <MatchReason fields={tender.matchedFields} />
        <div className="mt-3 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
          <p className="flex min-w-0 items-start gap-2">
            <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{tender.organizationName ?? "Organismo no informado"}</span>
          </p>
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {location || "Ubicación no informada"}
          </p>
          <p className="flex items-start gap-2 sm:col-span-2">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>
              Publicada el {formatDate(tender.publishedAt)} · Cierre: <span className="num">{formatDeadline(tender.closingAt, now)}</span>
            </span>
          </p>
        </div>
        <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Áreas de negocio">
          {rubrics.slice(0, 3).map((rubric) => (
            <li key={rubric.slug}>
              <Badge
                className={
                  rubric.slug === "sin-clasificar"
                    ? "bg-amber-50 text-amber-900 ring-1 ring-inset ring-amber-200"
                    : "text-slate-700 ring-1 ring-inset ring-slate-200"
                }
              >
                {rubric.name}
              </Badge>
            </li>
          ))}
        </ul>
        {note && <p className="mt-2 text-xs text-slate-600">{note}</p>}
        <div className="-ml-2.5 mt-2">
          <TenderRowActions code={tender.externalCode} title={tender.title} path={tenderPath(tender.externalCode)} />
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-100 pt-3 md:flex-col md:items-end md:justify-start md:border-l md:border-t-0 md:pl-5 md:pt-0 md:text-right">
        <div>
          <p className="text-xs font-medium text-slate-600">Monto estimado</p>
          <p className="num mt-1 text-base font-semibold text-slate-950">
            {formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)}
          </p>
        </div>
        {isOpen || tender.closingAt ? <ClosingBadge closingAt={tender.closingAt} now={now} /> : null}
      </div>
    </article>
  );
}

export function TenderList({ items, now = new Date() }: { items: Tender[]; now?: Date }) {
  return (
    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
      {items.map((item) => (
        <DiscardableCard key={item.id} code={item.externalCode} title={item.title}>
          <TenderCard tender={item} now={now} />
        </DiscardableCard>
      ))}
    </div>
  );
}
