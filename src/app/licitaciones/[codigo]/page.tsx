import {
  ArrowLeft,
  Building2,
  CalendarDays,
  ExternalLink,
  MapPin,
  PackageSearch,
  Tag,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { AppShell } from "@/components/app-shell";
import { DataNotice } from "@/components/data-notice";
import { SourceFooter } from "@/components/source-footer";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getTenderByCode } from "@/lib/data";
import { formatDate, formatDateTime, formatMoney, timeRemaining } from "@/lib/time";
import { cn } from "@/lib/utils";

type Props = { params: Promise<{ codigo: string }> };

function safeCode(value: string): string {
  try {
    return decodeURIComponent(value).slice(0, 100);
  } catch {
    return value.slice(0, 100);
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const code = safeCode((await params).codigo);
  const { tender } = await getTenderByCode(code);
  if (!tender) return { title: "Licitación no encontrada" };
  const description = (tender.description ?? `${tender.organizationName ?? "Organismo público"} · ${tender.status}`).slice(0, 155);
  return {
    title: tender.title,
    description,
    alternates: { canonical: `/licitaciones/${encodeURIComponent(tender.externalCode)}` },
    openGraph: { title: tender.title, description, type: "article" },
  };
}

export default async function TenderDetailPage({ params }: Props) {
  const code = safeCode((await params).codigo);
  const { tender, mode } = await getTenderByCode(code);
  if (!tender && (mode === "live" || mode === "demo")) notFound();
  if (!tender) {
    return (
      <AppShell mode={mode} syncLabel="Datos no configurados">
        <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
          <DataNotice mode={mode} />
          <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>
            <ArrowLeft className="size-4" /> Volver al buscador
          </Link>
        </div>
      </AppShell>
    );
  }

  const location = [tender.commune, tender.region].filter(Boolean).join(", ");
  const rubrics = tender.rubrics.length
    ? tender.rubrics
    : [{ slug: "sin-clasificar", name: "Sin clasificar" }];
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "GovernmentService",
    name: tender.title,
    identifier: tender.externalCode,
    provider: tender.organizationName ? { "@type": "GovernmentOrganization", name: tender.organizationName } : undefined,
    areaServed: location || undefined,
    url: tender.officialUrl || undefined,
  };

  return (
    <AppShell mode={mode} syncLabel={`Sincronizado ${formatDateTime(tender.lastSyncedAt)}`}>
      <div className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <DataNotice mode={mode} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <nav className="mb-5" aria-label="Migas de pan">
          <Link href="/" className="inline-flex items-center gap-2 rounded text-sm font-medium text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
            <ArrowLeft className="size-4" /> Todas las licitaciones
          </Link>
        </nav>

        <div className="flex flex-col gap-5 border-b border-slate-200 pb-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge className={tender.statusCode === 5 ? "bg-emerald-100 text-emerald-950" : "bg-slate-200 text-slate-800"}>
                {tender.status}
              </Badge>
              <span className="font-mono text-sm text-slate-600">{tender.externalCode}</span>
              {tender.tenderType && <span className="text-sm text-slate-500">Tipo {tender.tenderType}</span>}
            </div>
            <h1 className="balance text-2xl font-bold leading-8 tracking-[-0.025em] text-slate-950 sm:text-[28px]">
              {tender.title}
            </h1>
            <p className="mt-3 flex items-start gap-2 text-sm text-slate-600">
              <Building2 className="mt-0.5 size-4 shrink-0" />
              {tender.organizationName ?? "Organismo no informado"}
            </p>
          </div>
          {mode === "live" && tender.officialUrl ? (
            <a
              href={tender.officialUrl}
              target="_blank"
              rel="noreferrer"
              className={cn(buttonVariants({ variant: "default", size: "lg" }), "shrink-0")}
            >
              Ver en Mercado Público <ExternalLink className="size-4" />
            </a>
          ) : (
            <button className={cn(buttonVariants({ variant: "outline", size: "lg" }))} disabled>
              Ficha oficial no disponible en demo
            </button>
          )}
        </div>

        <section aria-labelledby="summary-heading" className="py-6">
          <h2 id="summary-heading" className="sr-only">Resumen de la licitación</h2>
          <div className="grid rounded-lg border border-slate-200 sm:grid-cols-2 lg:grid-cols-4">
            <div className="p-4 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Publicación</p>
              <p className="num mt-1 text-base font-semibold text-slate-950">{formatDate(tender.publishedAt)}</p>
            </div>
            <div className="border-t border-slate-200 p-4 sm:border-l sm:border-t-0 sm:p-5">
              <p className="text-sm font-medium text-slate-600">Cierre</p>
              <p className="num mt-1 text-base font-semibold text-slate-950">{formatDate(tender.closingAt)}</p>
              <p className="mt-1 text-xs text-teal-700">{timeRemaining(tender.closingAt)}</p>
            </div>
            <div className="border-t border-slate-200 p-4 lg:border-l lg:border-t-0 lg:p-5">
              <p className="text-sm font-medium text-slate-600">Monto estimado</p>
              <p className="num mt-1 text-base font-semibold text-slate-950">
                {formatMoney(tender.estimatedAmount, tender.currency)}
              </p>
            </div>
            <div className="border-t border-slate-200 p-4 sm:border-l lg:border-t-0 lg:p-5">
              <p className="text-sm font-medium text-slate-600">Ubicación</p>
              <p className="mt-1 text-base font-semibold text-slate-950">{location || "No informada"}</p>
            </div>
          </div>
        </section>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-8">
            <section aria-labelledby="description-heading">
              <h2 id="description-heading" className="text-lg font-semibold text-slate-950">Descripción</h2>
              <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-slate-700">
                {tender.description ?? "No se informó una descripción para esta licitación."}
              </p>
            </section>

            <section aria-labelledby="items-heading">
              <div className="flex items-center justify-between gap-3">
                <h2 id="items-heading" className="text-lg font-semibold text-slate-950">Productos y servicios</h2>
                <span className="num text-sm text-slate-500">{tender.items?.length ?? 0} ítems</span>
              </div>
              {tender.items?.length ? (
                <div className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
                  {tender.items.map((item) => (
                    <article key={item.id} className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_110px] sm:p-5">
                      <div className="min-w-0">
                        <div className="flex items-start gap-2">
                          <PackageSearch className="mt-0.5 size-4 shrink-0 text-slate-500" />
                          <div>
                            <h3 className="font-semibold text-slate-950">{item.productName}</h3>
                            {item.description && <p className="mt-1 text-sm leading-6 text-slate-600">{item.description}</p>}
                          </div>
                        </div>
                        <p className="mt-2 font-mono text-xs text-slate-500">
                          UNSPSC {item.category?.code ?? item.productCode ?? "no informado"}
                          {item.category?.name ? ` · ${item.category.name}` : ""}
                        </p>
                      </div>
                      <div className="sm:text-right">
                        <p className="text-xs font-medium text-slate-500">Cantidad</p>
                        <p className="num mt-1 text-sm font-semibold text-slate-950">
                          {item.quantity ?? "—"} {item.unitOfMeasure ?? ""}
                        </p>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-600">
                  El detalle de productos y categorías todavía no está disponible. La licitación permanece marcada como pendiente de enriquecimiento.
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-6" aria-label="Clasificación y antecedentes">
            <section className="rounded-lg bg-slate-50 p-4">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-950">
                <Tag className="size-4 text-slate-500" /> Rubros
              </h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {rubrics.map((rubric) => (
                  <Badge key={rubric.slug} className={rubric.slug === "sin-clasificar" ? "bg-amber-100 text-amber-950" : "bg-teal-100 text-teal-950"}>
                    {rubric.name}
                  </Badge>
                ))}
              </div>
            </section>
            <section className="rounded-lg bg-slate-50 p-4">
              <h2 className="text-base font-semibold text-slate-950">Antecedentes</h2>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="flex items-center gap-2 text-slate-500"><MapPin className="size-4" /> Región y comuna</dt>
                  <dd className="mt-1 text-slate-900">{location || "No informada"}</dd>
                </div>
                <div>
                  <dt className="flex items-center gap-2 text-slate-500"><CalendarDays className="size-4" /> Última actualización</dt>
                  <dd className="mt-1 text-slate-900">{formatDateTime(tender.lastSyncedAt)}</dd>
                </div>
              </dl>
            </section>
            {tender.categories.length > 0 && (
              <section>
                <h2 className="text-base font-semibold text-slate-950">Categorías UNSPSC</h2>
                <ul className="mt-3 space-y-2 text-sm text-slate-700">
                  {tender.categories.map((category) => (
                    <li key={category.code} className="rounded-md border border-slate-200 px-3 py-2">
                      <span className="font-mono text-xs text-slate-500">{category.code}</span>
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
