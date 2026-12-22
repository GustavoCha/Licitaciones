import { ArrowLeft, Building2, ExternalLink, PackageSearch, Tag } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { DataNotice } from "@/components/data-notice";
import { DetailActions } from "@/components/detail-actions";
import { EventBadges } from "@/components/event-badges";
import { NewSinceVisitBadge } from "@/components/tender-actions";
import {
  AwardSection,
  ConditionsList,
  EventsList,
  KeyDatesTimeline,
  milestones,
  SimilarTenders,
} from "@/components/tender-detail";
import { DeadlineBlock, KindBadge, StatusBadge } from "@/components/tender-list";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getSimilarTenders, getTenderByCode } from "@/lib/data";
import { plural, tenderTypeLabel } from "@/lib/glossary";
import { isCompraAgil, kindCopy } from "@/lib/mechanism";
import { siteUrl as publicSiteUrl } from "@/lib/site";
import { currencyLabel, formatAge, formatDate, formatDateTime, formatDeadline, formatMoney } from "@/lib/time";
import { codeFromParam } from "@/lib/url";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ codigo: string }> };

const QUANTITY = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 4 });


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = codeFromParam((await params).codigo);
  const { tender } = await getTenderByCode(code);
  if (!tender) return { title: isCompraAgil(code) ? "Compra ágil no encontrada" : "Licitación no encontrada", robots: { index: false, follow: true } };
  const summary = [tender.organizationName ?? "Organismo público", tender.status, `cierre ${formatDeadline(tender.closingAt)}`].join(" · ");
  const description = (tender.description ? `${summary}. ${tender.description}` : summary).slice(0, 155);
  return {
    title: tender.title,
    description,
    alternates: { canonical: `/licitaciones/${encodeURIComponent(tender.externalCode)}` },
    openGraph: { title: tender.title, description, type: "article" },
  };
}

export default async function TenderDetailPage({ params }: Props) {
  const code = codeFromParam((await params).codigo);
  const { tender, mode, incidentId } = await getTenderByCode(code);
  // F-3: un código inexistente o fuera de la ventana responde 404 real (no hay `loading` en
  // este segmento, así que el estado HTTP se decide antes de enviar la respuesta).
  if (!tender && (mode === "live" || mode === "demo")) notFound();
  if (!tender) {
    return (
      <AppShell mode={mode} syncLabel={mode === "error" ? "Error de datos" : "Datos no configurados"}>
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <DataNotice mode={mode} incidentId={incidentId} />
          <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
            <ArrowLeft className="size-4" aria-hidden="true" /> Volver al buscador
          </Link>
        </div>
      </AppShell>
    );
  }

  const now = new Date();
  const similar = await getSimilarTenders(tender.externalCode);
  const location = [tender.commune, tender.region].filter(Boolean).join(", ");
  const rubrics = tender.rubrics.length ? tender.rubrics : [{ slug: "sin-clasificar", name: "Sin clasificar", matchedCode: null }];
  const typeExplanation = tenderTypeLabel(tender.tenderType);
  const kind = kindCopy(tender.externalCode);
  const isOpen = tender.statusCode === 5 && tender.closingAt !== null && new Date(tender.closingAt) > now;
  const items = tender.items ?? [];
  // F-13: migas de pan en JSON-LD (tipo soportado); no se declara un tipo de servicio que no corresponde.
  const siteUrl = publicSiteUrl();
  const detailUrl = `${siteUrl}/licitaciones/${encodeURIComponent(tender.externalCode)}`;
  const calendarHref = milestones(tender).some((entry) => entry.key !== "published" && new Date(entry.at) > now)
    ? `/licitaciones/${encodeURIComponent(tender.externalCode)}/calendario.ics`
    : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Licitaciones", item: siteUrl },
      {
        "@type": "ListItem",
        position: 2,
        name: tender.title,
        item: detailUrl,
      },
    ],
  };

  return (
    <AppShell mode={mode} syncLabel={`Ficha sincronizada ${formatAge(tender.lastSyncedAt, now) ?? ""}`.trim()} syncTitle={formatDateTime(tender.lastSyncedAt)}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[1180px] px-4 pb-6 pt-4 sm:px-6 lg:px-8 lg:pb-8">
          <DataNotice mode={mode} />
          <nav className="mb-2" aria-label="Migas de pan">
            <Link
              href={(kind.agil ? "/?mecanismo=compra-agil" : "/") as Route}
              className="-ml-1 inline-flex min-h-11 items-center gap-1.5 rounded px-1 text-sm font-medium text-ink-2 hover:text-ink"
            >
              <ArrowLeft className="size-4" aria-hidden="true" /> {kind.agil ? "Todas las compras ágiles" : "Todas las licitaciones"}
            </Link>
          </nav>

          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
            <div className="max-w-3xl">
              <div className="flex flex-wrap items-center gap-2 text-sm text-ink-2">
                <span className="num">{tender.externalCode}</span>
                <span className="text-xs">
                  <KindBadge tender={tender} />
                </span>
                <StatusBadge statusCode={tender.statusCode} status={tender.status} />
                <NewSinceVisitBadge firstSeenAt={tender.firstSeenAt} />
                <EventBadges events={tender.recentEvents?.length ? tender.recentEvents : tender.events?.slice(0, 3)} />
              </div>
              <h1 className="balance mt-2 text-[26px] font-bold leading-[1.15] tracking-[-0.02em] text-ink sm:text-[32px]">{tender.title}</h1>
              <p className="mt-3 flex flex-wrap items-start gap-x-3 gap-y-1 text-[15px] text-ink-2">
                <span className="inline-flex items-start gap-2">
                  <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {tender.organizationName ?? "Organismo no informado"}
                </span>
                {(tender.organizationCode || tender.organizationName) && (
                  <Link
                    href={
                      `/?organismo=${encodeURIComponent(tender.organizationName ?? tender.organizationCode ?? "")}${kind.agil ? "&mecanismo=compra-agil" : ""}` as Route
                    }
                    className="text-sm font-medium text-stamp underline-offset-4 hover:underline"
                  >
                    {kind.agil ? "Ver sus otras compras ágiles" : "Ver sus otras licitaciones"}
                  </Link>
                )}
              </p>
            </div>
            {mode === "live" && tender.officialUrl ? (
              <a href={tender.officialUrl} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "default", size: "lg" }), "justify-self-start")}>
                Ver en Mercado Público <ExternalLink className="size-4" aria-hidden="true" />
                <span className="sr-only">(abre en una pestaña nueva)</span>
              </a>
            ) : (
              <button type="button" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "justify-self-start")} disabled>
                Ficha oficial no disponible en demo
              </button>
            )}
          </div>

          <section aria-labelledby="summary-heading" className="mt-6">
            <h2 id="summary-heading" className="sr-only">
              Resumen de la {kind.noun}
            </h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-5 border-y border-rule py-5 md:grid-cols-[auto_repeat(3,minmax(0,1fr))] md:gap-x-10">
              <div className="col-span-2 md:col-span-1">
                <dt className="sr-only">Cierre de ofertas</dt>
                <dd>
                  <DeadlineBlock closingAt={tender.closingAt} now={now} size="lg" />
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-3">{kind.amount}</dt>
                <dd className="num mt-1 text-lg font-semibold text-ink">{formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)}</dd>
                {tender.estimatedAmount !== null && tender.currency && <dd className="mt-0.5 text-xs text-ink-2">{currencyLabel(tender.currency)}</dd>}
              </div>
              <div>
                <dt className="text-xs text-ink-3">Publicación</dt>
                <dd className="num mt-1 text-lg font-semibold text-ink">{formatDate(tender.publishedAt)}</dd>
              </div>
              <div className="col-span-2 md:col-span-1">
                <dt className="text-xs text-ink-3">Ubicación</dt>
                <dd className="mt-1 text-lg font-semibold text-ink">{location || "No informada"}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-ink-2">Fechas y horas en hora de Chile. Los plazos pueden cambiar: verifica siempre en la ficha oficial.</p>
          </section>

          <div className="mt-5">
            <DetailActions code={tender.externalCode} title={tender.title} url={detailUrl} calendarHref={calendarHref} />
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1180px] px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
          <div className="min-w-0 space-y-9 rounded-lg border border-rule bg-white p-5 sm:p-7">
            <KeyDatesTimeline tender={tender} now={now} />
            <section aria-labelledby="description-heading">
              <h2 id="description-heading" className="text-lg font-semibold text-ink">
                Descripción
              </h2>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-ink-2">
                {tender.description ?? (kind.agil ? tender.title : "No se informó una descripción para esta licitación.")}
              </p>
            </section>

            <section aria-labelledby="items-heading">
              <div className="flex items-center justify-between gap-3">
                <h2 id="items-heading" className="text-lg font-semibold text-ink">
                  Productos y servicios
                </h2>
                <span className="num text-sm text-ink-2">{plural(items.length, "ítem", "ítems")}</span>
              </div>
              {items.length ? (
                <ul className="mt-3 divide-y divide-rule rounded-lg border border-rule">
                  {items.map((item) => (
                    <li key={item.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_120px] sm:p-5">
                      <div className="min-w-0">
                        <div className="flex items-start gap-2">
                          <PackageSearch className="mt-0.5 size-4 shrink-0 text-ink-3" aria-hidden="true" />
                          <div>
                            <h3 className="font-semibold text-ink">{item.productName}</h3>
                            {item.description && <p className="mt-1 text-sm leading-6 text-ink-2">{item.description}</p>}
                          </div>
                        </div>
                        <p className="mt-2 num text-xs text-ink-2">
                          UNSPSC {item.category?.code ?? item.productCode ?? "no informado"}
                          {item.category?.name ? ` · ${item.category.name}` : ""}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-xs font-medium text-ink-2">Cantidad</p>
                        <p className="num mt-1 text-sm font-semibold text-ink">
                          {item.quantity !== null ? `${QUANTITY.format(item.quantity)} ${item.unitOfMeasure ?? ""}`.trim() : "No informada"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 rounded-lg border border-dashed border-rule p-5 text-sm text-ink-2">
                  {tender.enrichmentStatus === "abandoned"
                    ? `Mercado Público no entregó el detalle de productos para esta ${kind.noun}. Revisa la ficha oficial.`
                    : kind.agil && !isOpen
                      ? "LicitaFoco descarga los productos solicitados de las compras ágiles mientras reciben cotizaciones. Revisa la ficha oficial para ver el detalle."
                      : "El detalle de productos y categorías todavía no está disponible; se completará en una próxima actualización."}
                </div>
              )}
            </section>
            <EventsList tender={tender} />
            <SimilarTenders items={similar.data} now={now} />
          </div>

          <aside className="space-y-6" aria-label="Clasificación y antecedentes">
            <section className="rounded-lg border border-rule bg-white p-4" aria-labelledby="rubros-heading">
              <h2 id="rubros-heading" className="flex items-center gap-2 text-base font-semibold text-ink">
                <Tag className="size-4 text-ink-3" aria-hidden="true" /> Áreas de negocio
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {rubrics.map((rubric) => (
                  <li key={rubric.slug}>
                    {rubric.slug === "sin-clasificar" ? (
                      <Badge className="bg-soon-tint text-soon ring-1 ring-inset ring-soon/30">{rubric.name}</Badge>
                    ) : (
                      <Link
                        href={`/?rubro=${encodeURIComponent(rubric.slug)}` as Route}
                        className="inline-flex min-h-11 items-center rounded-md border border-rule px-2.5 text-sm text-ink hover:border-stamp hover:text-stamp lg:min-h-8"
                        title={rubric.matchedCode ? `Clasificada por el código UNSPSC ${rubric.matchedCode}` : undefined}
                      >
                        {rubric.name}
                        <span className="sr-only"> (ver otras licitaciones de esta área)</span>
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs leading-5 text-ink-2">Toca un área para ver otras licitaciones de los últimos 7 días.</p>
            </section>
            <section className="rounded-lg border border-rule bg-white p-4" aria-labelledby="antecedentes-heading">
              <h2 id="antecedentes-heading" className="text-base font-semibold text-ink">
                Antecedentes
              </h2>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="text-ink-2">{kind.agil ? "Mecanismo" : "Tipo de licitación"}</dt>
                  <dd className="mt-1 text-ink">
                    {kind.agil ? (
                      "Compra Ágil: cotización directa para compras de menor monto, con plazos de días"
                    ) : tender.tenderType ? (
                      <>
                        <span className="num">{tender.tenderType}</span>
                        {typeExplanation ? ` · ${typeExplanation}` : " · Tipo no descrito en el diccionario oficial"}
                      </>
                    ) : (
                      "No informado"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-2">Última actualización de esta ficha</dt>
                  <dd className="mt-1 text-ink">{formatDateTime(tender.lastSyncedAt)}</dd>
                </div>
              </dl>
            </section>
            <ConditionsList tender={tender} />
            <AwardSection tender={tender} />
            {tender.categories.length > 0 && (
              <section aria-labelledby="unspsc-heading">
                <h2 id="unspsc-heading" className="text-base font-semibold text-ink">
                  Categorías UNSPSC
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-ink-2">
                  {tender.categories.map((category) => (
                    <li key={category.code} className="rounded-md border border-rule bg-white px-3 py-2">
                      <span className="num text-xs text-ink-2">{category.code}</span>
                      <span className="mt-0.5 block">{category.name}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
