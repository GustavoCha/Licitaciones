import { AlertTriangle, Search, SlidersHorizontal, X } from "lucide-react";
import type { Metadata, Route } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { ClosingAgenda } from "@/components/closing-agenda";
import { DataNotice } from "@/components/data-notice";
import { FILTERS_FORM_ID, FILTERS_PANEL_ID, FiltersPanel } from "@/components/filters-panel";
import { Pagination } from "@/components/pagination";
import { MechanismSwitch } from "@/components/mechanism-tabs";
import { LastVisitLink, RecentSearches, SearchTools } from "@/components/search-tools";
import { Shortcuts } from "@/components/shortcuts";
import { SortMenu } from "@/components/sort-menu";
import { TenderList } from "@/components/tender-list";
import { PageSizeControl } from "@/components/page-size-control";
import { Button } from "@/components/ui/button";
import { parseChileCompraDate } from "@/lib/chilecompra/normalizer";
import { getDashboardData } from "@/lib/data";
import { getEnv } from "@/lib/env";
import { plural } from "@/lib/glossary";
import { MECHANISM_COPY, mechanismHome, mechanismOf } from "@/lib/mechanism";
import type { MechanismValue } from "@/lib/types";
import { AGENDA_COOKIE, AGENDA_HIDDEN } from "@/lib/preferences";
import { expandSearch } from "@/lib/search-query";
import { parseTenderFilters, type RawSearchParams } from "@/lib/search-params";
import { assessSyncHealth, type SyncHealth } from "@/lib/sync-health";
import { formatAge, formatDateRange, formatDateTime, publicDateWindow } from "@/lib/time";
import type { DashboardData, DashboardMetrics, SyncStatus } from "@/lib/types";
import { activeFilters, hrefWith, type ActiveFilter } from "@/lib/url";

export const revalidate = 300;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
    types: { "application/atom+xml": [{ url: "/feed.xml", title: "Licitaciones de los últimos 7 días" }] },
  },
};

const COUNT = new Intl.NumberFormat("es-CL");

/** Tipo de compra entre paréntesis cuando no es el predeterminado, para distinguir recientes. */
const MECHANISM_SUFFIX: Record<MechanismValue, string> = { licitacion: "", compra_agil: " (compras ágiles)", todas: " (todas)" };

/** Etiqueta corta de una búsqueda para "recientes" (sólo si hay texto o filtros). */
function searchLabel(q: string | undefined, chips: ActiveFilter[], mechanism: MechanismValue): string | null {
  const others = chips.filter((chip) => chip.key !== "q");
  const suffix = MECHANISM_SUFFIX[mechanism];
  if (q) return `${others.length ? `“${q}” + ${others.length} ${others.length === 1 ? "filtro" : "filtros"}` : `“${q}”`}${suffix}`;
  if (!others.length) return null;
  return others
    .slice(0, 2)
    .map((chip) => chip.value)
    .join(", ")
    .concat(others.length > 2 ? ` + ${others.length - 2}` : "", suffix);
}

type SyncView = { sync: SyncStatus; subject: string | null };

/**
 * Estado de la sincronización que corresponde a la vista: licitaciones y compras ágiles se cargan
 * por separado. En "Todas" se muestra la más atrasada y se nombra. Si el estado de Compra Ágil no
 * se pudo leer, se usa el de licitaciones.
 */
function syncFor(data: DashboardData, mechanism: MechanismValue): SyncView {
  const compraAgil = data.syncCompraAgil;
  if (mechanism === "licitacion" || !compraAgil) return { sync: data.sync, subject: null };
  if (mechanism === "compra_agil") return { sync: compraAgil, subject: "Compras ágiles" };
  const time = (sync: SyncStatus) => (sync.lastSuccessfulAt ? Date.parse(sync.lastSuccessfulAt) : Number.NEGATIVE_INFINITY);
  return time(compraAgil) < time(data.sync)
    ? { sync: compraAgil, subject: "Compras ágiles" }
    : { sync: data.sync, subject: "Licitaciones" };
}

/** Aviso de datos atrasados: una línea, porque la cabecera ya muestra el estado en ámbar. */
function SyncBanner({ health, lastSuccessfulAt, subject }: { health: SyncHealth; lastSuccessfulAt: string | null; subject: string | null }) {
  if (health.state !== "stale" && health.state !== "never") return null;
  const age = formatAge(lastSuccessfulAt) ?? "hace varias horas";
  return (
    <div className="mb-4 flex items-start gap-2 rounded-md border border-soon/30 bg-soon-tint px-3 py-1.5 text-[13px] leading-5 text-ink" role="status">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-soon" aria-hidden="true" />
      {health.state === "never" ? (
        <p>
          Todavía no hay una carga exitosa{subject ? ` de ${subject.toLowerCase()}` : ""} desde Mercado Público; los resultados
          pueden estar incompletos.
        </p>
      ) : (
        <p>
          <span className="font-semibold">{subject ? `${subject}: datos de ${age}.` : `Datos de ${age}.`}</span>{" "}
          <span className="sm:hidden">Última carga: {formatDateTime(lastSuccessfulAt)}.</span>
          <span className="hidden sm:inline">
            Lo que ves es la última carga exitosa ({formatDateTime(lastSuccessfulAt)}); lo publicado después aparecerá con la próxima.
          </span>
        </p>
      )}
    </div>
  );
}

/** «a», «b» y «c». */
function quotedList(values: string[]): string {
  const quoted = values.map((value) => `«${value}»`);
  return quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} y ${quoted.at(-1)}` : (quoted[0] ?? "");
}

/**
 * Explica por qué aparecen resultados sin todas las palabras escritas: sinónimos sumados y, si
 * ninguna las tenía todas, que se muestran las que tienen alguna. Dice cómo volver a lo exacto.
 */
function QueryNote({ q, synonyms, loose, noun }: { q?: string; synonyms: string[]; loose: boolean; noun: string }) {
  if (!q || (!loose && !synonyms.length)) return null;
  return (
    <p className="mt-1 max-w-[46rem] text-sm leading-6 text-ink-2" data-testid="nota-busqueda">
      {loose && (
        <span className="font-medium text-ink">
          Ninguna {noun} tiene todas las palabras de «{q}», así que mostramos las que tienen alguna.{" "}
        </span>
      )}
      {synonyms.length > 0 && <>También buscamos {quotedList(synonyms)}. </>}
      Para buscar exactamente lo que escribiste, ponlo entre comillas.
    </p>
  );
}

/** Resumen de la ventana pública en una frase (no depende de los filtros). */
function WindowSummary({ metrics, windowLabel, live }: { metrics: DashboardMetrics; windowLabel: string; live: boolean }) {
  if (!metrics.recent) return <p className="mt-2 text-base text-ink-2">Publicadas del {windowLabel}.</p>;
  return (
    <p className="mt-2 max-w-3xl text-[15px] leading-6 text-ink-2 sm:text-base sm:leading-7">
      <span className="num font-semibold text-ink">{COUNT.format(metrics.recent)}</span> publicadas en Mercado Público del {windowLabel}
      {live ? "" : " (datos de demostración)"}.{" "}
      <span className="num font-semibold text-ink">{COUNT.format(metrics.open)}</span> todavía reciben ofertas
      {metrics.closingSoon ? (
        <>
          {" "}
          y <span className="num font-semibold text-due">{COUNT.format(metrics.closingSoon)}</span> cierran en menos de 48 horas
        </>
      ) : null}
      .
    </p>
  );
}

export default async function Home({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const raw = await searchParams;
  const now = new Date();
  const filters = parseTenderFilters(raw, now);
  const [data, cookieStore] = await Promise.all([getDashboardData(filters), cookies()]);
  const agendaHidden = cookieStore.get(AGENDA_COOKIE)?.value === AGENDA_HIDDEN;
  const mechanism = mechanismOf(filters);
  const { sync, subject } = syncFor(data, mechanism);
  const health = assessSyncHealth(sync, now, getEnv().SYNC_STALE_AFTER_HOURS);
  const age = formatAge(sync.lastSuccessfulAt, now);
  const syncLabel =
    data.mode === "demo" ? "Modo demostración" : sync.lastSuccessfulAt ? `Actualizado ${age}` : "Sin sincronización exitosa";
  const syncTitle = `${subject ? `${subject}: ú` : "Ú"}ltima actualización exitosa: ${formatDateTime(sync.lastSuccessfulAt)}`;
  const chips = activeFilters(filters, data.options, now);
  const filterCount = chips.filter((chip) => chip.key !== "q").length;
  const windowLabel = `${formatDateRange(filters.publishedFrom, filters.publishedTo)}, hora de Chile`;
  const window = publicDateWindow(now);
  const total = data.search.total;
  const label = searchLabel(filters.q, chips, mechanism);
  const currentSearch = label ? { href: hrefWith(filters, {}, now), label } : null;
  // Inicio de la ventana en hora de Chile (con su horario de verano), como instante UTC.
  const windowStart = parseChileCompraDate(`${window.from}T00:00:00`) ?? now.toISOString();
  const copy = MECHANISM_COPY[mechanism];
  const resetHref = mechanismHome(filters);

  return (
    <AppShell mode={data.mode} syncLabel={syncLabel} syncTitle={syncTitle}
      stale={data.mode === "live" && (health.state === "stale" || health.state === "never")}
    >
      <section aria-labelledby="titulo-portada" className="border-b border-rule bg-white">
        <div className="mx-auto max-w-[1440px] px-4 pb-6 pt-5 sm:px-6 lg:px-8 lg:pt-6">
          <DataNotice mode={data.mode} message={data.errorMessage} incidentId={data.incidentId} />
          {data.mode === "live" && <SyncBanner health={health} lastSuccessfulAt={sync.lastSuccessfulAt} subject={subject} />}

          <MechanismSwitch filters={filters} facets={data.facets} now={now} />
          <h1
            id="titulo-portada"
            className="balance mt-5 text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px] lg:text-[52px]"
          >
            {copy.title}
          </h1>
          <WindowSummary metrics={data.metrics} windowLabel={formatDateRange(window.from, window.to)} live={data.mode === "live"} />

          <div className="group/buscar relative mt-5 flex gap-2">
            <div role="search" className="flex min-w-0 flex-1 gap-2">
              <label htmlFor="main-search" className="sr-only">
                {copy.searchLabel}
              </label>
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                <input
                  id="main-search"
                  name="q"
                  form={FILTERS_FORM_ID}
                  type="search"
                  defaultValue={filters.q}
                  className="h-14 w-full rounded-md border border-ink/25 bg-white pl-12 pr-4 text-base text-ink outline-none placeholder:text-ink-3 hover:border-ink/45 focus-visible:border-stamp focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-stamp/25 sm:text-lg md:pr-12"
                  placeholder="Servicio, producto, organismo o código"
                  maxLength={120}
                  enterKeyHint="search"
                  aria-describedby="ayuda-busqueda"
                />
                <kbd
                  className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-rule bg-paper px-2 py-0.5 text-xs text-ink-2 md:block"
                  aria-hidden="true"
                >
                  /
                </kbd>
              </div>
              <Button type="submit" form={FILTERS_FORM_ID} className="h-14 min-h-14 w-14 px-0 text-base sm:w-auto sm:px-6">
                <Search className="size-5 sm:hidden" aria-hidden="true" />
                <span className="sr-only sm:not-sr-only">Buscar</span>
              </Button>
            </div>
            <button
              type="button"
              popoverTarget={FILTERS_PANEL_ID}
              className="relative inline-flex h-14 min-w-14 shrink-0 items-center justify-center gap-2 rounded-md border border-rule bg-white px-3 text-sm font-semibold text-ink hover:border-ink-3 lg:hidden"
            >
              <SlidersHorizontal className="size-5" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Filtros</span>
              {filterCount > 0 && (
                <span className="num absolute -right-1.5 -top-1.5 rounded-full bg-stamp px-1.5 text-xs leading-5 text-white sm:static sm:rounded">
                  {filterCount}
                  <span className="sr-only"> activos</span>
                </span>
              )}
            </button>
            {/* La sintaxis aparece al escribir, sobre la fila de atajos y sin moverla. */}
            <p
              id="ayuda-busqueda"
              className="pointer-events-none absolute left-0 top-full z-10 mt-1 hidden rounded border border-rule bg-white px-2 py-1 text-xs text-ink-2 sm:group-focus-within/buscar:block"
            >
              Usa comillas para una frase exacta y un guion para excluir: <span className="font-medium text-ink">&quot;aseo industrial&quot; -arriendo</span>
            </p>
          </div>

          <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Shortcuts filters={filters} now={now} />
            <div className="flex flex-col gap-1 lg:items-end">
              {!filters.seenAfter && <LastVisitLink baseHref={hrefWith(filters, { desde: null }, now)} windowStart={windowStart} />}
              <RecentSearches current={currentSearch} />
            </div>
          </div>

          {data.facets && (
            <div className="mt-6">
              <ClosingAgenda
                days={data.facets.closingDays}
                later={data.facets.closingLater}
                filters={filters}
                now={now}
                collapsed={agendaHidden}
                noun={{ one: copy.one, many: copy.many }}
              />
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto grid max-w-[1440px] grid-cols-[minmax(0,1fr)] items-start gap-6 px-0 py-6 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-8 lg:px-8">
        <FiltersPanel filters={filters} options={data.options} facets={data.facets} now={now} />

        <section aria-labelledby="results-heading" className="min-w-0">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-3 px-4 sm:px-0">
            <div>
              <h2 id="results-heading" className="num text-xl font-bold tracking-[-0.01em] text-ink" aria-live="polite">
                {plural(total, `${copy.one} encontrada`, `${copy.many} encontradas`)}
              </h2>
              <p className="mt-0.5 text-sm text-ink-2">Publicadas del {windowLabel}.</p>
              <QueryNote q={filters.q} synonyms={expandSearch(filters.q).synonyms} loose={Boolean(data.looseMatch)} noun={copy.one} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SortMenu filters={filters} />
              <PageSizeControl filters={filters} />
              {total > 0 && <SearchTools filters={filters} total={total} />}
            </div>
          </div>

          {chips.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2 px-4 sm:px-0">
              <h3 className="sr-only">Filtros activos</h3>
              <ul className="flex flex-wrap gap-1.5">
                {chips.map((chip) => (
                  <li key={chip.key}>
                    <Link
                      href={hrefWith(filters, chip.remove) as Route}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-stamp/30 bg-stamp-tint px-2.5 text-sm text-stamp-strong hover:border-stamp lg:min-h-8"
                    >
                      <span className="text-stamp-strong/80">{chip.label}:</span>
                      <span className="max-w-[16rem] truncate font-semibold">{chip.value}</span>
                      <X className="size-3.5" aria-hidden="true" />
                      <span className="sr-only">(quitar filtro)</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={resetHref as Route} className="inline-flex min-h-11 items-center rounded px-1 text-sm font-medium text-ink-2 underline-offset-4 hover:text-ink hover:underline lg:min-h-8">
                Limpiar todo
              </Link>
            </div>
          )}

          {data.search.items.length > 0 ? (
            <TenderList items={data.search.items} now={now} />
          ) : (
            <div className="mx-4 rounded-lg border border-dashed border-rule bg-white px-6 py-14 text-center sm:mx-0">
              <h3 className="text-lg font-semibold text-ink">{copy.empty}</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-2">
                {filters.page > 1 && total > 0
                  ? "Esta página ya no tiene resultados. Vuelve a la primera página."
                  : "Prueba con palabras más generales o quita un filtro. La búsqueda siempre se limita a lo publicado en los últimos 7 días."}
              </p>
              {chips.length > 0 && (
                <Link href={resetHref as Route} className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-stamp underline-offset-4 hover:underline">
                  Quitar todos los filtros
                </Link>
              )}
            </div>
          )}
          <div className="px-4 sm:px-0">
            <Pagination filters={filters} total={total} />
          </div>
        </section>
      </div>
    </AppShell>
  );
}
