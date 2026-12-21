import { CalendarCheck2, CheckCircle2, Circle, History } from "lucide-react";
import Link from "next/link";

import { tenderPath } from "@/components/tender-list";
import { AMOUNT_ESTIMATION, eventLabel, KEY_DATE_LABELS, PAYMENT_MODALITY, plural, TIME_UNITS } from "@/lib/glossary";
import { formatDate, formatDateTime, formatDeadline, formatMoney } from "@/lib/time";
import type { SimilarTender, Tender, TenderEvent } from "@/lib/types";
import { cn } from "@/lib/utils";

type Milestone = { key: string; label: string; at: string };

/** Hitos informados, en orden cronológico (L-1). */
export function milestones(tender: Tender): Milestone[] {
  const entries: Milestone[] = [{ key: "published", label: KEY_DATE_LABELS.published!, at: tender.publishedAt }];
  for (const [key, value] of Object.entries(tender.keyDates ?? {})) {
    if (typeof value === "string" && KEY_DATE_LABELS[key]) entries.push({ key, label: KEY_DATE_LABELS[key], at: value });
  }
  if (tender.closingAt) entries.push({ key: "closing", label: KEY_DATE_LABELS.closing!, at: tender.closingAt });
  // A igual hora se respeta el orden del proceso (p. ej., apertura técnica antes que económica).
  const order = Object.keys(KEY_DATE_LABELS);
  return entries
    .filter((entry) => !Number.isNaN(new Date(entry.at).getTime()))
    .sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime() || order.indexOf(a.key) - order.indexOf(b.key));
}

export function KeyDatesTimeline({ tender, now }: { tender: Tender; now: Date }) {
  const entries = milestones(tender);
  const nextIndex = entries.findIndex((entry) => new Date(entry.at) > now);
  return (
    <section aria-labelledby="calendario-heading">
      <h2 id="calendario-heading" className="text-lg font-semibold text-slate-950">
        Calendario de la licitación
      </h2>
      <ol className="mt-3 space-y-0">
        {entries.map((entry, index) => {
          const past = new Date(entry.at) <= now;
          const next = index === nextIndex;
          return (
            <li key={entry.key} className="relative grid grid-cols-[24px_minmax(0,1fr)] gap-3 pb-4 last:pb-0">
              {index < entries.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-18px)] w-px bg-slate-200" aria-hidden="true" />}
              <span className="mt-0.5 flex justify-center" aria-hidden="true">
                {past ? (
                  <CheckCircle2 className="size-5 text-slate-400" />
                ) : (
                  <Circle className={cn("size-5", next ? "fill-teal-700 text-teal-700" : "text-slate-400")} />
                )}
              </span>
              <div>
                <p className={cn("text-sm", next ? "font-semibold text-slate-950" : past ? "text-slate-600" : "text-slate-800")}>
                  {entry.label}
                  {next && <span className="ml-2 rounded bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-teal-900">Próximo hito</span>}
                  <span className="sr-only">{past ? " (ya ocurrió)" : " (pendiente)"}</span>
                </p>
                <p className="num text-sm text-slate-600">
                  {entry.key === "closing" ? formatDeadline(entry.at, now) : formatDateTime(entry.at)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {entries.length <= 2 && (
        <p className="mt-3 text-sm text-slate-600">Mercado Público no informó otras fechas para esta licitación.</p>
      )}
    </section>
  );
}

function yesNo(value: boolean | undefined, yes = "Sí", no = "No"): string | null {
  return value === undefined ? null : value ? yes : no;
}

/** Condiciones documentadas en el diccionario oficial; sólo se muestran las informadas. */
export function ConditionsList({ tender }: { tender: Tender }) {
  const c = tender.conditions ?? {};
  const unit = c.contractDurationUnit ? TIME_UNITS[c.contractDurationUnit] : undefined;
  const rows: Array<[string, string | null | undefined]> = [
    ["Unidad de compra", c.buyingUnit],
    ["Tipo de estimación del monto", c.estimationType ? AMOUNT_ESTIMATION[c.estimationType] : null],
    ["Modalidad de pago", c.paymentModality ? PAYMENT_MODALITY[c.paymentModality] : null],
    [
      "Duración del contrato",
      c.contractDuration !== undefined
        ? unit
          ? `${new Intl.NumberFormat("es-CL").format(c.contractDuration)} ${c.contractDuration === 1 ? unit[0] : unit[1]}`
          : String(c.contractDuration)
        : null,
    ],
    ["Contrato renovable", yesNo(c.renewable)],
    ["Subcontratación", yesNo(c.subcontracting, "Permitida", "No permitida")],
    ["Apertura de ofertas", c.stages ? (c.stages === 1 ? "En una etapa" : c.stages === 2 ? "En dos etapas" : `${c.stages} etapas`) : null],
    ["Extensión de plazo", yesNo(c.deadlineExtension)],
    ["Dirección de la visita a terreno", c.siteVisitAddress],
    ["Reclamos informados por Mercado Público", c.complaints !== undefined ? new Intl.NumberFormat("es-CL").format(c.complaints) : null],
  ];
  const visible = rows.filter((row): row is [string, string] => Boolean(row[1]));
  return (
    <section className="rounded-lg border border-slate-200 p-4" aria-labelledby="condiciones-heading">
      <h2 id="condiciones-heading" className="text-base font-semibold text-slate-950">
        Condiciones
      </h2>
      {visible.length ? (
        <dl className="mt-3 space-y-3 text-sm">
          {visible.map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-600">{label}</dt>
              <dd className="mt-0.5 text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-slate-600">No informadas en el detalle de Mercado Público.</p>
      )}
    </section>
  );
}

export function AwardSection({ tender }: { tender: Tender }) {
  const award = tender.award;
  if (!award) return null;
  return (
    <section className="rounded-lg border border-slate-200 p-4" aria-labelledby="adjudicacion-heading">
      <h2 id="adjudicacion-heading" className="text-base font-semibold text-slate-950">
        Adjudicación
      </h2>
      <dl className="mt-3 space-y-3 text-sm">
        {award.date && (
          <div>
            <dt className="text-slate-600">Fecha</dt>
            <dd className="mt-0.5 text-slate-900">{formatDate(award.date)}</dd>
          </div>
        )}
        {award.number && (
          <div>
            <dt className="text-slate-600">Número del acto</dt>
            <dd className="mt-0.5 font-mono text-slate-900">{award.number}</dd>
          </div>
        )}
        {award.bidders !== undefined && (
          <div>
            <dt className="text-slate-600">Ofertas recibidas</dt>
            <dd className="mt-0.5 text-slate-900">{plural(award.bidders, "oferta", "ofertas")}</dd>
          </div>
        )}
      </dl>
      {award.actUrl && (
        <a
          href={award.actUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          Ver acta de adjudicación <span className="sr-only">(abre en una pestaña nueva)</span>
        </a>
      )}
    </section>
  );
}

function eventDetail(event: TenderEvent): string | null {
  if (event.field === "closing_at") {
    const from = event.oldValue ? formatDateTime(event.oldValue) : "sin fecha";
    const to = event.newValue ? formatDateTime(event.newValue) : "sin fecha";
    return `De ${from} a ${to}`;
  }
  if (event.field === "estimated_amount") {
    // SQL guarda "48000000.0000 CLP" (monto y moneda); desconocido es NULL.
    const value = (raw: string | null) => {
      if (raw === null) return "No informado";
      const [amount, currency] = raw.split(" ");
      const number = Number(amount);
      return Number.isFinite(number) ? formatMoney(number, currency ?? null) : raw;
    };
    return `De ${value(event.oldValue)} a ${value(event.newValue)}`;
  }
  if (event.oldValue || event.newValue) return `De ${event.oldValue ?? "—"} a ${event.newValue ?? "—"}`;
  return null;
}

/** Historial de cambios detectados (B-5): lo que cambió desde que LicitaFoco registró la licitación. */
export function EventsList({ tender }: { tender: Tender }) {
  const events = tender.events ?? [];
  return (
    <section aria-labelledby="cambios-heading">
      <h2 id="cambios-heading" className="flex items-center gap-2 text-lg font-semibold text-slate-950">
        <History className="size-5 text-slate-500" aria-hidden="true" /> Cambios detectados
      </h2>
      {events.length ? (
        <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
          {events.map((event, index) => (
            <li key={`${event.kind}-${event.detectedAt}-${index}`} className="p-4 text-sm">
              <p className="font-semibold text-slate-950">{eventLabel(event.kind)}</p>
              {eventDetail(event) && <p className="num mt-0.5 text-slate-700">{eventDetail(event)}</p>}
              <p className="mt-1 text-xs text-slate-600">Detectado el {formatDateTime(event.detectedAt)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-slate-600">
          Sin cambios de plazo, estado, monto o productos
          {tender.firstSeenAt ? ` desde que LicitaFoco la registró el ${formatDateTime(tender.firstSeenAt)}` : ""}.
        </p>
      )}
    </section>
  );
}

export function SimilarTenders({ items, now }: { items: SimilarTender[]; now: Date }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="similares-heading">
      <h2 id="similares-heading" className="flex items-center gap-2 text-lg font-semibold text-slate-950">
        <CalendarCheck2 className="size-5 text-slate-500" aria-hidden="true" /> Abiertas y similares
      </h2>
      <p className="mt-1 text-sm text-slate-600">Comparten categoría UNSPSC o área de negocio y siguen recibiendo ofertas.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.externalCode} className="rounded-lg border border-slate-200 p-4">
            <Link
              href={tenderPath(item.externalCode)}
              className="font-semibold leading-5 text-slate-950 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              {item.title}
            </Link>
            <p className="mt-1 text-xs text-slate-600">{[item.organizationName, item.region].filter(Boolean).join(" · ") || "Organismo no informado"}</p>
            <p className="num mt-2 text-sm text-slate-800">Cierre: {formatDeadline(item.closingAt, now)}</p>
            <p className="num text-sm text-slate-800">{formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
