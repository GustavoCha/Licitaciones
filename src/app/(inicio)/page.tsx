import { AlertTriangle, Search, SlidersHorizontal, X } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { DataNotice } from "@/components/data-notice";
import { FILTERS_FORM_ID, FILTERS_PANEL_ID, FiltersPanel } from "@/components/filters-panel";
import { MetricsStrip } from "@/components/metrics-strip";
import { Pagination } from "@/components/pagination";
import { LastVisitLink, RecentSearches, SearchTools } from "@/components/search-tools";
import { Shortcuts } from "@/components/shortcuts";
import { SortMenu } from "@/components/sort-menu";
import { SourceFooter } from "@/components/source-footer";
import { TenderList } from "@/components/tender-list";
import { TenderTable } from "@/components/tender-table";
import { ViewControls } from "@/components/view-controls";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseChileCompraDate } from "@/lib/chilecompra/normalizer";
import { getDashboardData } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { plural } from "@/lib/glossary";
import { parseTenderFilters, parseView, type RawSearchParams } from "@/lib/search-params";
import { assessSyncHealth, type SyncHealth } from "@/lib/sync-health";
import { formatAge, formatDateRange, formatDateTime, publicDateWindow } from "@/lib/time";
import { activeFilters, hrefWith, type ActiveFilter } from "@/lib/url";

export const revalidate = 300;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
    types: { "application/atom+xml": [{ url: "/feed.xml", title: "Licitaciones de los últimos 7 días" }] },
  },
};

/** Etiqueta corta de una búsqueda para "Recientes" (sólo si hay texto o filtros). */
function searchLabel(q: string | undefined, chips: ActiveFilter[]): string | null {
  const others = chips.filter((chip) => chip.key !== "q");
  if (q) return others.length ? `“${q}” + ${others.length} ${others.length === 1 ? "filtro" : "filtros"}` : `“${q}”`;
  if (!others.length) return null;
  return others
    .slice(0, 2)
    .map((chip) => chip.value)
    .join(" · ")
    .concat(others.length > 2 ? ` + ${others.length - 2}` : "");
}

function SyncBanner({ health, lastSuccessfulAt }: { health: SyncHealth; lastSuccessfulAt: string | null }) {
  if (health.state !== "stale" && health.state !== "never") return null;
  const text =
    health.state === "never"
      ? "Todavía no hay una sincronización exitosa con Mercado Público. Los resultados pueden estar incompletos."
      : `Los datos pueden estar desactualizados: la última actualización exitosa fue ${formatAge(lastSuccessfulAt) ?? "hace varias horas"} (${formatDateTime(lastSuccessfulAt)}). Se muestran los datos válidos de esa carga.`;
  return (
    <div className="mb-5 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>{text}</p>
    </div>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const now = new Date();
  const filters = parseTenderFilters(raw, now);
  const view = parseView(raw);
  const data = await getDashboardData(filters);
  const health = assessSyncHealth(data.sync, now, getEnv().SYNC_STALE_AFTER_HOURS);
  const age = formatAge(data.sync.lastSuccessfulAt, now);
  const syncLabel =
    data.mode === "demo" ? "Modo demostración" : data.sync.lastSuccessfulAt ? `Actualizado ${age}` : "Sin sincronización exitosa";
  const chips = activeFilters(filters, data.options, now);
  const filterCount = chips.filter((chip) => chip.key !== "q").length;
  const windowLabel = `${formatDateRange(filters.publishedFrom, filters.publishedTo)}, hora de Chile`;
  const total = data.search.total;
  const label = searchLabel(filters.q, chips);
  const currentSearch = label ? { href: hrefWith(filters, {}, { view }, now), label } : null;
  // Inicio de la ventana en hora de Chile (con su horario de verano), como instante UTC.
  const windowStart = parseChileCompraDate(`${publicDateWindow(now).from}T00:00:00`) ?? now.toISOString();

  return (
    <AppShell mode={data.mode} syncLabel={syncLabel} syncTitle={`Última actualización exitosa: ${formatDateTime(data.sync.lastSuccessfulAt)}`}>
      <div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <DataNotice mode={data.mode} message={data.errorMessage} incidentId={data.incidentId} />
        {data.mode === "live" && <SyncBanner health={health} lastSuccessfulAt={data.sync.lastSuccessfulAt} />}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.025em] text-slate-950">Licitaciones de los últimos 7 días</h1>
            <p className="mt-1 text-sm text-slate-600">Publicadas del {windowLabel}.</p>
          </div>
          {data.mode === "live" && (
            <p className="text-xs text-slate-600" title={formatDateTime(data.sync.lastSuccessfulAt)}>
              Datos actualizados {age ?? "—"}
            </p>
          )}
        </div>

        <div className="mt-5 grid gap-2 sm:flex">
          <div role="search" className="flex min-w-0 flex-1 gap-2">
            <label htmlFor="main-search" className="sr-only">
              Buscar licitaciones
            </label>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 size-5 text-slate-500" aria-hidden="true" />
              <Input
                id="main-search"
                name="q"
                form={FILTERS_FORM_ID}
                type="search"
                defaultValue={filters.q}
                className="h-11 pl-10 text-base lg:h-11"
                placeholder="Busca por servicio, producto, organismo o palabra clave"
                maxLength={120}
                enterKeyHint="search"
              />
            </div>
            <Button type="submit" form={FILTERS_FORM_ID} size="lg">
              Buscar
            </Button>
          </div>
          <button
            type="button"
            popoverTarget={FILTERS_PANEL_ID}
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:hidden"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            Filtros
            {filterCount > 0 && (
              <span className="num rounded bg-slate-950 px-1.5 text-xs text-white">
                {filterCount}
                <span className="sr-only"> activos</span>
              </span>
            )}
          </button>
        </div>
        <Shortcuts filters={filters} view={view} now={now} />
        {!filters.seenAfter && <LastVisitLink baseHref={hrefWith(filters, { desde: null }, { view }, now)} windowStart={windowStart} />}
        <RecentSearches current={currentSearch} />

        <div className="mt-5">
          <MetricsStrip metrics={data.metrics} windowLabel={windowLabel} />
        </div>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-6">
          <FiltersPanel filters={filters} options={data.options} view={view} />
          <section aria-labelledby="results-heading" className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <h2 id="results-heading" className="num text-base font-semibold text-slate-950" aria-live="polite">
                {plural(total, "licitación encontrada", "licitaciones encontradas")}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <SortMenu filters={filters} view={view} />
                <ViewControls filters={filters} view={view} />
                {total > 0 && <SearchTools filters={filters} total={total} />}
              </div>
            </div>

            {chips.length > 0 && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h3 className="sr-only">Filtros activos</h3>
                <ul className="flex flex-wrap gap-2">
                  {chips.map((chip) => (
                    <li key={chip.key}>
                      <Link
                        href={hrefWith(filters, chip.remove, { view }) as Route}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 text-sm text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8"
                      >
                        <span className="text-slate-600">{chip.label}:</span>
                        <span className="max-w-[16rem] truncate font-medium">{chip.value}</span>
                        <X className="size-3.5 text-slate-500" aria-hidden="true" />
                        <span className="sr-only">(quitar filtro)</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/"
                  className="inline-flex min-h-11 items-center rounded px-1 text-sm font-medium text-teal-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8"
                >
                  Limpiar todo
                </Link>
              </div>
            )}

            {data.search.items.length > 0 ? (
              view === "tabla" ? (
                <TenderTable items={data.search.items} now={now} />
              ) : (
                <TenderList items={data.search.items} now={now} />
              )
            ) : (
              <div className="rounded-lg border border-dashed border-slate-300 px-6 py-14 text-center">
                <h3 className="text-lg font-semibold text-slate-950">No encontramos licitaciones</h3>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
                  {filters.page > 1 && total > 0
                    ? "Esta página ya no tiene resultados. Vuelve a la primera página."
                    : "Prueba con términos más generales o quita algún filtro. La búsqueda siempre se limita a publicaciones de los últimos 7 días."}
                </p>
                {chips.length > 0 && (
                  <Link href="/" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-teal-800 underline-offset-4 hover:underline">
                    Limpiar todos los filtros
                  </Link>
                )}
              </div>
            )}
            <Pagination filters={filters} total={total} view={view} />
          </section>
        </div>
        <SourceFooter />
      </div>
    </AppShell>
  );
}
