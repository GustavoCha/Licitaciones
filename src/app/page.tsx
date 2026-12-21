import { AlertTriangle, Search } from "lucide-react";

import { AppShell } from "@/components/app-shell";
import { DataNotice } from "@/components/data-notice";
import { FiltersPanel } from "@/components/filters-panel";
import { MetricsStrip } from "@/components/metrics-strip";
import { Pagination } from "@/components/pagination";
import { SourceFooter } from "@/components/source-footer";
import { TenderList } from "@/components/tender-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getDashboardData } from "@/lib/data";
import { parseTenderFilters, type RawSearchParams } from "@/lib/search-params";
import { shouldShowSyncWarning } from "@/lib/sync-health";
import { formatDateTime } from "@/lib/time";

export const revalidate = 300;

export default async function Home({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const filters = parseTenderFilters(raw);
  const data = await getDashboardData(filters);
  const showSyncWarning = data.mode === "live" && shouldShowSyncWarning(data.sync);
  const syncLabel =
    data.mode === "demo"
      ? "Modo demostración"
      : data.sync.lastSuccessfulAt
        ? `Actualizado ${formatDateTime(data.sync.lastSuccessfulAt)}`
        : "Sin sincronización";

  return (
    <AppShell mode={data.mode} syncLabel={syncLabel}>
      <div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <DataNotice mode={data.mode} message={data.errorMessage} />
        {showSyncWarning && (
          <div className="mb-5 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" role="status">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <p>
              No se ha logrado una actualización útil durante más de 12 horas. Se conservan los datos válidos de la carga anterior
              {data.sync.lastSuccessfulAt ? ` (${formatDateTime(data.sync.lastSuccessfulAt)})` : ""}.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.025em] text-slate-950">Licitaciones recientes</h1>
            <p className="mt-1 text-sm text-slate-600">
              Oportunidades publicadas entre {filters.publishedFrom} y {filters.publishedTo}, hora de Chile.
            </p>
          </div>
          <p className="text-xs text-slate-500">Última actualización de datos: {formatDateTime(data.sync.lastSuccessfulAt)}</p>
        </div>

        <form action="/" method="get" role="search" className="mt-5 flex gap-2">
          <label htmlFor="main-search" className="sr-only">Buscar licitaciones</label>
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 size-5 text-slate-500" aria-hidden="true" />
            <Input
              id="main-search"
              name="q"
              defaultValue={filters.q}
              className="h-11 pl-10 text-base"
              placeholder="Busca por servicio, producto, organismo o palabra clave"
              maxLength={120}
            />
          </div>
          <Button type="submit" size="lg">Buscar</Button>
        </form>

        <div className="mt-5">
          <MetricsStrip metrics={data.metrics} />
        </div>

        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6">
          <FiltersPanel filters={filters} options={data.options} />
          <section aria-labelledby="results-heading" className="min-w-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 id="results-heading" className="text-base font-semibold text-slate-950">Resultados</h2>
                <p className="num mt-0.5 text-sm text-slate-600">{data.search.total} licitaciones encontradas</p>
              </div>
              <p className="text-xs text-slate-500">
                {filters.sort === "closing" ? "Próximas a cerrar" : filters.sort === "amount_desc" ? "Mayor monto" : filters.sort === "amount_asc" ? "Menor monto" : "Más recientes"}
              </p>
            </div>
            <TenderList items={data.search.items} />
            <Pagination
              page={data.search.page}
              pageSize={data.search.pageSize}
              total={data.search.total}
              raw={raw}
            />
          </section>
        </div>
        <SourceFooter />
      </div>
    </AppShell>
  );
}
