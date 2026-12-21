import { ArrowLeft, Building2, ExternalLink, PackageSearch, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { DataNotice } from "@/components/data-notice";
import { DetailActions } from "@/components/detail-actions";
import { SourceFooter } from "@/components/source-footer";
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
import { ClosingBadge, StatusBadge } from "@/components/tender-list";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getSimilarTenders, getTenderByCode } from "@/lib/data";
import { plural, tenderTypeLabel } from "@/lib/glossary";
import { siteUrl as publicSiteUrl } from "@/lib/site";
import { currencyLabel, formatAge, formatDate, formatDateTime, formatDeadline, formatMoney } from "@/lib/time";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ codigo: string }> };

const QUANTITY = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 4 });

function safeCode(value: string): string {
  try {
    return decodeURIComponent(value).trim().slice(0, 100);
  } catch {
    return value.trim().slice(0, 100);
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = safeCode((await params).codigo);
  const { tender } = await getTenderByCode(code);
  if (!tender) return { title: "Licitación no encontrada", robots: { index: false, follow: true } };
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
  const code = safeCode((await params).codigo);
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
      <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <DataNotice mode={mode} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
        <nav className="mb-3" aria-label="Migas de pan">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2 rounded text-sm font-medium text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            <ArrowLeft className="size-4" aria-hidden="true" /> Todas las licitaciones
          </Link>
        </nav>

        <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <StatusBadge statusCode={tender.statusCode} status={tender.status} />
              <span className="font-mono text-sm text-slate-600">{tender.externalCode}</span>
              <NewSinceVisitBadge firstSeenAt={tender.firstSeenAt} />
              <EventBadges events={tender.recentEvents?.length ? tender.recentEvents : tender.events?.slice(0, 3)} />
            </div>
            <h1 className="balance text-2xl font-bold leading-8 tracking-[-0.025em] text-slate-950 sm:text-[28px]">{tender.title}</h1>
            <p className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {tender.organizationName ?? "Organismo no informado"}
            </p>
            <div className="mt-4">
              <DetailActions code={tender.externalCode} title={tender.title} url={detailUrl} calendarHref={calendarHref} />
            </div>
          </div>
          {mode === "live" && tender.officialUrl ? (
            <a href={tender.officialUrl} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "default", size: "lg" }), "shrink-0")}>
              Ver en Mercado Público <ExternalLink className="size-4" aria-hidden="true" />
              <span className="sr-only">(abre en una pestaña nueva)</span>
            </a>
          ) : (
            <button type="button" className={cn(buttonVariants({ variant: "outline", size: "lg" }))} disabled>
              Ficha oficial no disponible en demo
            </button>
          )}
        </div>

        <section aria-labelledby="summary-heading" className="py-6">
          <h2 id="summary-heading" className="sr-only">
            Resumen de la licitación
          </h2>
          <dl className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-4">
            <div className="bg-white p-4 sm:p-5">
              <dt className="text-sm font-medium text-slate-600">Cierre de ofertas</dt>
              <dd className="num mt-1 text-base font-semibold text-slate-950">{formatDeadline(tender.closingAt, now)}</dd>
              <dd className="mt-2">
                <ClosingBadge closingAt={tender.closingAt} now={now} />
              </dd>
            </div>
            <div className="bg-white p-4 sm:p-5">
              <dt className="text-sm font-medium text-slate-600">Publicación</dt>
              <dd className="num mt-1 text-base font-semibold text-slate-950">{formatDate(tender.publishedAt)}</dd>
            </div>
            <div className="bg-white p-4 sm:p-5">
              <dt className="text-sm font-medium text-slate-600">Monto estimado</dt>
              <dd className="num mt-1 text-base font-semibold text-slate-950">
                {formatMoney(tender.estimatedAmount, tender.currency, tender.amountVisibility)}
              </dd>
              {tender.estimatedAmount !== null && tender.currency && (
                <dd className="mt-1 text-xs text-slate-600">{currencyLabel(tender.currency)}</dd>
              )}
            </div>
            <div className="bg-white p-4 sm:p-5">
              <dt className="text-sm font-medium text-slate-600">Ubicación</dt>
              <dd className="mt-1 text-base font-semibold text-slate-950">{location || "No informada"}</dd>
            </div>
          </dl>
          <p className="mt-2 text-xs text-slate-600">Fechas y horas en hora de Chile. Los plazos pueden cambiar: verifica siempre en la ficha oficial.</p>
        </section>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-8">
            <KeyDatesTimeline tender={tender} now={now} />
            <section aria-labelledby="description-heading">
              <h2 id="description-heading" className="text-lg font-semibold text-slate-950">
                Descripción
              </h2>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-slate-700">
                {tender.description ?? "No se informó una descripción para esta licitación."}
              </p>
            </section>

            <section aria-labelledby="items-heading">
              <div className="flex items-center justify-between gap-3">
                <h2 id="items-heading" className="text-lg font-semibold text-slate-950">
                  Productos y servicios
                </h2>
                <span className="num text-sm text-slate-600">{plural(items.length, "ítem", "ítems")}</span>
              </div>
              {items.length ? (
                <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {items.map((item) => (
                    <li key={item.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_120px] sm:p-5">
                      <div className="min-w-0">
                        <div className="flex items-start gap-2">
                          <PackageSearch className="mt-0.5 size-4 shrink-0 text-slate-500" aria-hidden="true" />
                          <div>
                            <h3 className="font-semibold text-slate-950">{item.productName}</h3>
                            {item.description && <p className="mt-1 text-sm leading-6 text-slate-600">{item.description}</p>}
                          </div>
                        </div>
                        <p className="mt-2 font-mono text-xs text-slate-600">
                          UNSPSC {item.category?.code ?? item.productCode ?? "no informado"}
                          {item.category?.name ? ` · ${item.category.name}` : ""}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-xs font-medium text-slate-600">Cantidad</p>
                        <p className="num mt-1 text-sm font-semibold text-slate-950">
                          {item.quantity !== null ? `${QUANTITY.format(item.quantity)} ${item.unitOfMeasure ?? ""}`.trim() : "No informada"}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mt-3 rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-600">
                  {tender.enrichmentStatus === "abandoned"
                    ? "Mercado Público no entregó el detalle de productos para esta licitación. Revisa la ficha oficial."
                    : "El detalle de productos y categorías todavía no está disponible; se completará en una próxima actualización."}
                </div>
              )}
            </section>
            <EventsList tender={tender} />
            <SimilarTenders items={similar.data} now={now} />
          </div>

          <aside className="space-y-6" aria-label="Clasificación y antecedentes">
            <section className="rounded-lg border border-slate-200 p-4" aria-labelledby="rubros-heading">
              <h2 id="rubros-heading" className="flex items-center gap-2 text-base font-semibold text-slate-950">
                <Tag className="size-4 text-slate-500" aria-hidden="true" /> Áreas de negocio
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {rubrics.map((rubric) => (
                  <li key={rubric.slug}>
                    <Badge
                      className={
                        rubric.slug === "sin-clasificar"
                          ? "bg-amber-50 text-amber-950 ring-1 ring-inset ring-amber-200"
                          : "text-slate-800 ring-1 ring-inset ring-slate-200"
                      }
                      title={rubric.matchedCode ? `Clasificada por el código UNSPSC ${rubric.matchedCode}` : undefined}
                    >
                      {rubric.name}
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
            <section className="rounded-lg border border-slate-200 p-4" aria-labelledby="antecedentes-heading">
              <h2 id="antecedentes-heading" className="text-base font-semibold text-slate-950">
                Antecedentes
              </h2>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="text-slate-600">Tipo de licitación</dt>
                  <dd className="mt-1 text-slate-900">
                    {tender.tenderType ? (
                      <>
                        <span className="font-mono">{tender.tenderType}</span>
                        {typeExplanation ? ` · ${typeExplanation}` : " · Tipo no descrito en el diccionario oficial"}
                      </>
                    ) : (
                      "No informado"
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-600">Última actualización de esta ficha</dt>
                  <dd className="mt-1 text-slate-900">{formatDateTime(tender.lastSyncedAt)}</dd>
                </div>
              </dl>
            </section>
            <ConditionsList tender={tender} />
            <AwardSection tender={tender} />
            {tender.categories.length > 0 && (
              <section aria-labelledby="unspsc-heading">
                <h2 id="unspsc-heading" className="text-base font-semibold text-slate-950">
                  Categorías UNSPSC
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {tender.categories.map((category) => (
                    <li key={category.code} className="rounded-md border border-slate-200 px-3 py-2">
                      <span className="font-mono text-xs text-slate-600">{category.code}</span>
                      <span className="mt-0.5 block">{category.name}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </aside>
        </div>
        <SourceFooter />
      </div>
    </AppShell>
  );
}
