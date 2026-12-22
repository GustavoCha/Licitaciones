import { CalendarCheck2, CheckCircle2, Circle, History } from "lucide-react";
import Link from "next/link";

import { tenderPath } from "@/components/tender-list";
import { AMOUNT_ESTIMATION, eventLabel, KEY_DATE_LABELS, PAYMENT_MODALITY, plural, TIME_UNITS } from "@/lib/glossary";
import { kindCopy } from "@/lib/mechanism";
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

export function KeyDatesTimeline({ tender, now, level = "h2" }: { tender: Tender; now: Date; level?: "h2" | "h3" }) {
  const entries = milestones(tender);
  const nextIndex = entries.findIndex((entry) => new Date(entry.at) > now);
  const Heading = level;
  const id = level === "h2" ? "calendario-heading" : "vista-rapida-calendario";
  return (
    <section aria-labelledby={id}>
      <Heading id={id} className={level === "h2" ? "text-lg font-semibold text-ink" : "text-base font-semibold text-ink"}>
        {kindCopy(tender.externalCode).calendar}
      </Heading>
      <ol className="mt-3 space-y-0">
        {entries.map((entry, index) => {
          const past = new Date(entry.at) <= now;
          const next = index === nextIndex;
          return (
            <li key={entry.key} className="relative grid grid-cols-[24px_minmax(0,1fr)] gap-3 pb-4 last:pb-0">
              {index < entries.length - 1 && <span className="absolute left-[11px] top-6 h-[calc(100%-18px)] w-px bg-rule" aria-hidden="true" />}
              <span className="mt-0.5 flex justify-center" aria-hidden="true">
                {past ? (
                  <CheckCircle2 className="size-5 text-ink-3" />
                ) : (
                  <Circle className={cn("size-5", next ? "fill-stamp text-stamp" : "text-ink-3")} />
                )}
              </span>
              <div>
                <p className={cn("text-sm", next ? "font-semibold text-ink" : past ? "text-ink-2" : "text-ink")}>
                  {entry.label}
                  {next && <span className="ml-2 rounded bg-stamp-tint px-1.5 py-0.5 text-xs font-semibold text-stamp-strong">Próximo hito</span>}
                  <span className="sr-only">{past ? " (ya ocurrió)" : " (pendiente)"}</span>
                </p>
                <p className="num text-sm text-ink-2">
                  {entry.key === "closing" ? formatDeadline(entry.at, now) : formatDateTime(entry.at)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {entries.length <= 2 && (
        <p className="mt-3 text-sm text-ink-2">Mercado Público no informó otras fechas para esta {kindCopy(tender.externalCode).noun}.</p>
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
    ["Llamado", c.call === 1 ? "Primer llamado" : c.call === 2 ? "Segundo llamado" : null],
    ["Ofertas recibidas hasta ahora", c.offersReceived !== undefined ? plural(c.offersReceived, "oferta", "ofertas") : null],
    ["Dirección de entrega", c.deliveryAddress],
    ["Plazo de entrega", c.deliveryDays !== undefined ? plural(c.deliveryDays, "día", "días") : null],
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
    <section className="rounded-lg border border-rule bg-white p-4" aria-labelledby="condiciones-heading">
      <h2 id="condiciones-heading" className="text-base font-semibold text-ink">
        Condiciones
      </h2>
      {visible.length ? (
        <dl className="mt-3 space-y-3 text-sm">
          {visible.map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink-2">{label}</dt>
              <dd className="mt-0.5 text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-ink-2">No informadas en el detalle de Mercado Público.</p>
      )}
    </section>
  );
}

export function AwardSection({ tender }: { tender: Tender }) {
  const award = tender.award;
  if (!award) return null;
  return (
    <section className="rounded-lg border border-rule bg-white p-4" aria-labelledby="adjudicacion-heading">
      <h2 id="adjudicacion-heading" className="text-base font-semibold text-ink">
        Adjudicación
      </h2>
      <dl className="mt-3 space-y-3 text-sm">
        {award.date && (
          <div>
            <dt className="text-ink-2">Fecha</dt>
            <dd className="mt-0.5 text-ink">{formatDate(award.date)}</dd>
          </div>
        )}
        {award.number && (
          <div>
            <dt className="text-ink-2">Número del acto</dt>
            <dd className="mt-0.5 num text-ink">{award.number}</dd>
          </div>
        )}
        {award.bidders !== undefined && (
          <div>
            <dt className="text-ink-2">Ofertas recibidas</dt>
            <dd className="mt-0.5 text-ink">{plural(award.bidders, "oferta", "ofertas")}</dd>
          </div>
        )}
      </dl>
      {award.actUrl && (
        <a
          href={award.actUrl}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-stamp underline-offset-4 hover:underline"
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
      <h2 id="cambios-heading" className="flex items-center gap-2 text-lg font-semibold text-ink">
        <History className="size-5 text-ink-3" aria-hidden="true" /> Cambios detectados
      </h2>
      {events.length ? (
        <ul className="mt-3 divide-y divide-rule rounded-lg border border-rule">
          {events.map((event, index) => (
            <li key={`${event.kind}-${event.detectedAt}-${index}`} className="p-4 text-sm">
              <p className="font-semibold text-ink">{eventLabel(event.kind)}</p>
              {eventDetail(event) && <p className="num mt-0.5 text-ink-2">{eventDetail(event)}</p>}
              <p className="mt-1 text-xs text-ink-2">Detectado el {formatDateTime(event.detectedAt)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-2">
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
      <h2 id="similares-heading" className="flex items-center gap-2 text-lg font-semibold text-ink">
        <CalendarCheck2 className="size-5 text-ink-3" aria-hidden="true" /> Abiertas y similares
      </h2>
      <p className="mt-1 text-sm text-ink-2">Comparten categoría UNSPSC o área de negocio y siguen recibiendo ofertas.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {items.map((item) => (
          <li key={item.externalCode} className="rounded-lg border border-rule bg-white p-4">
            <Link
              href={tenderPath(item.externalCode)}
              className="font-semibold leading-5 text-ink hover:text-stamp hover:underline"
            >
              {item.title}
            </Link>
            <p className="mt-1 text-xs text-ink-2">{[item.organizationName, item.region].filter(Boolean).join(" · ") || "Organismo no informado"}</p>
            <p className="num mt-2 text-sm text-ink">Cierre: {formatDeadline(item.closingAt, now)}</p>
            <p className="num text-sm text-ink">{formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
