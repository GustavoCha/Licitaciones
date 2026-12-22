import { ExternalLink } from "lucide-react";

import { EventBadges } from "@/components/event-badges";
import { FollowButton } from "@/components/tender-actions";
import { KeyDatesTimeline } from "@/components/tender-detail";
import { DeadlineBlock, KindBadge, StatusBadge, tenderPath } from "@/components/tender-list";
import { buttonVariants } from "@/components/ui/button";
import { plural, regionShortName, tenderTypeShort } from "@/lib/glossary";
import { kindCopy } from "@/lib/mechanism";
import { formatDate, formatMoney } from "@/lib/time";
import type { DataMode, Tender } from "@/lib/types";
import { cn } from "@/lib/utils";

const QUANTITY = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 4 });
const ITEMS_SHOWN = 5;

/**
 * Contenido de la vista rápida: lo necesario para decidir si vale la pena abrir la ficha (plazo,
 * monto, organismo, productos y calendario). La ficha completa se abre con navegación normal.
 */
export function TenderQuickView({ tender, mode, now }: { tender: Tender; mode: DataMode; now: Date }) {
  const items = tender.items ?? [];
  const place = [tender.commune, tender.region ? regionShortName(tender.region) : null].filter(Boolean).join(", ");
  const typeHint = tenderTypeShort(tender.tenderType);
  const kind = kindCopy(tender.externalCode);
  return (
    <article className="px-4 pb-10 pt-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-2">
        <span className="num">{tender.externalCode}</span>
        <KindBadge tender={tender} />
        <StatusBadge statusCode={tender.statusCode} status={tender.status} />
        <EventBadges events={tender.recentEvents?.length ? tender.recentEvents : tender.events?.slice(0, 3)} />
      </div>
      <h2 id="vista-rapida-titulo" className="balance mt-2 text-2xl font-bold leading-tight tracking-[-0.015em] text-ink">
        {tender.title}
      </h2>
      <p className="mt-2 text-sm text-ink-2">
        {tender.organizationName ?? "Organismo no informado"}
        {place && <span className="text-ink-3">, {place}</span>}
      </p>

      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-4 border-y border-rule py-4 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="row-span-2 sm:row-span-1">
          <dt className="sr-only">Cierre de ofertas</dt>
          <dd>
            <DeadlineBlock closingAt={tender.closingAt} now={now} size="lg" />
          </dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">{kind.amount}</dt>
          <dd className="num mt-0.5 text-lg font-semibold text-ink">{formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)}</dd>
        </div>
        <div>
          <dt className="text-xs text-ink-3">Publicada</dt>
          <dd className="num mt-0.5 text-sm font-medium text-ink">{formatDate(tender.publishedAt)}</dd>
          {typeHint && <dd className="mt-1 text-xs text-ink-2">{typeHint}</dd>}
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <FollowButton code={tender.externalCode} className="border border-rule bg-white px-3 text-sm lg:min-h-10" />
        {/* Navegación completa: la ficha se carga como página propia, no dentro de la vista rápida. */}
        <a href={tenderPath(tender.externalCode)} className={cn(buttonVariants({ variant: "dark" }))}>
          Ver ficha completa
        </a>
        {mode === "live" && tender.officialUrl && (
          <a href={tender.officialUrl} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }))}>
            Mercado Público <ExternalLink className="size-4" aria-hidden="true" />
            <span className="sr-only">(abre en una pestaña nueva)</span>
          </a>
        )}
      </div>

      <section aria-labelledby="vista-rapida-descripcion" className="mt-7">
        <h3 id="vista-rapida-descripcion" className="text-base font-semibold text-ink">
          Descripción
        </h3>
        <p className="mt-2 line-clamp-[8] whitespace-pre-line text-[15px] leading-7 text-ink-2">
          {tender.description ?? (kind.agil ? tender.title : `No se informó una descripción para esta ${kind.noun}.`)}
        </p>
      </section>

      <section aria-labelledby="vista-rapida-items" className="mt-7">
        <h3 id="vista-rapida-items" className="flex items-baseline justify-between gap-3 text-base font-semibold text-ink">
          Productos y servicios
          <span className="num text-sm font-normal text-ink-2">{plural(items.length, "ítem", "ítems")}</span>
        </h3>
        {items.length ? (
          <ul className="mt-2 divide-y divide-rule-soft border-y border-rule-soft">
            {items.slice(0, ITEMS_SHOWN).map((item) => (
              <li key={item.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                <span className="min-w-0 text-ink">{item.productName}</span>
                <span className="num shrink-0 text-ink-2">
                  {item.quantity !== null ? `${QUANTITY.format(item.quantity)} ${item.unitOfMeasure ?? ""}`.trim() : "Cantidad no informada"}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-ink-2">El detalle de productos todavía no está disponible.</p>
        )}
        {items.length > ITEMS_SHOWN && (
          <p className="mt-2 text-sm text-ink-2">Y {plural(items.length - ITEMS_SHOWN, "ítem más", "ítems más")} en la ficha completa.</p>
        )}
      </section>

      <div className="mt-7">
        <KeyDatesTimeline tender={tender} now={now} level="h3" />
      </div>
    </article>
  );
}
