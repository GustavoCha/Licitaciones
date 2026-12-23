import { Search } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { AccountNav, AccountNotice } from "@/components/account-nav";
import { Logo } from "@/components/logo";
import { FollowedCount, SlashToSearch } from "@/components/shell-client";
import type { DataMode } from "@/lib/types";
import { cn } from "@/lib/utils";

type AppShellProps = {
  children: ReactNode;
  mode?: DataMode;
  syncLabel?: string;
  /** Texto completo del estado (fecha exacta), para lectores de pantalla y `title`. */
  syncTitle?: string;
  /** Datos reales pero sin una carga exitosa reciente: el punto pasa a ámbar, como el aviso. */
  stale?: boolean;
  current?: "explorar" | "seguidas" | "metodologia" | "avisos" | "cuenta" | "ingresar" | "otra";
};

const NAV = [
  { key: "explorar", href: "/" as Route, label: "Explorar", short: "Explorar" },
  { key: "seguidas", href: "/seguidas" as Route, label: "Seguidas", short: "Seguidas" },
  { key: "metodologia", href: "/metodologia" as Route, label: "Cómo funciona", short: "Ayuda" },
] as const;

const MODE_DOT: Record<DataMode, string> = {
  live: "bg-open",
  demo: "bg-soon",
  unconfigured: "bg-soon",
  error: "bg-due",
};

function SyncStatus({ mode, label, title, stale }: { mode: DataMode; label?: string; title?: string; stale?: boolean }) {
  return (
    <p className="flex shrink-0 items-center gap-2 text-xs text-ink-2" title={title}>
      <span className={cn("size-2 rounded-full", stale ? "bg-soon" : MODE_DOT[mode])} aria-hidden="true" />
      <span className="sm:hidden">{mode === "demo" ? "Demo" : stale ? "Desactualizado" : mode === "live" ? "En línea" : "Atención"}</span>
      <span className="hidden sm:inline">{label ?? "Estado de datos"}</span>
      {title && <span className="sr-only">. {title}</span>}
    </p>
  );
}

/** Búsqueda compacta en la barra superior, para las páginas que no son la portada. */
function TopSearch() {
  return (
    <form action="/" method="get" role="search" className="relative hidden w-full max-w-sm md:block">
      <label htmlFor="top-search" className="sr-only">
        Buscar licitaciones
      </label>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
      <input
        id="top-search"
        name="q"
        type="search"
        maxLength={120}
        placeholder="Buscar licitaciones"
        className="h-10 w-full rounded-md border border-rule bg-paper pl-9 pr-9 text-sm text-ink placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-stamp focus-visible:bg-white focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-stamp/25"
      />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-rule bg-white px-1.5 text-[11px] text-ink-3">
        /
      </kbd>
    </form>
  );
}

function SiteFooter() {
  return (
    <footer className="border-t border-rule bg-white">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 py-8 text-sm text-ink-2 sm:px-6 md:grid-cols-[minmax(0,1fr)_auto] lg:px-8">
        <div className="max-w-2xl space-y-2 leading-6">
          <p>
            <strong className="font-semibold text-ink">Fuente de datos: Dirección ChileCompra.</strong> LicitaFoco es una plataforma
            independiente y no pertenece a ChileCompra ni al Gobierno de Chile.
          </p>
          <p>Los antecedentes oficiales y sus eventuales modificaciones deben verificarse siempre en Mercado Público.</p>
        </div>
        <nav aria-label="Enlaces del sitio">
          <ul className="flex flex-wrap gap-x-5 md:flex-col md:items-end">
            <li>
              <Link href="/metodologia" className="inline-flex min-h-11 items-center hover:text-ink hover:underline md:min-h-8">
                Cómo funciona
              </Link>
            </li>
            <li>
              <a href="https://www.chilecompra.cl/api/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center hover:text-ink hover:underline md:min-h-8">
                API de ChileCompra<span className="sr-only"> (abre en una pestaña nueva)</span>
              </a>
            </li>
            <li>
              <a href="https://www.mercadopublico.cl/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center hover:text-ink hover:underline md:min-h-8">
                Mercado Público<span className="sr-only"> (abre en una pestaña nueva)</span>
              </a>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export function AppShell({ children, mode, syncLabel, syncTitle, stale = false, current = "explorar" }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-md bg-ink text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:inline-flex focus:min-h-11 focus:items-center focus:px-4"
      >
        Saltar al contenido
      </a>
      <SlashToSearch />
      <header className="sticky top-0 z-40 border-b border-rule bg-white">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-2 px-3 sm:gap-4 sm:px-6 lg:gap-8 lg:px-8">
          <Logo compact />
          <nav aria-label="Navegación principal" className="flex items-center">
            {NAV.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={current === item.key ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 items-center px-2 text-sm font-medium sm:px-3",
                  current === item.key
                    ? "text-ink after:absolute after:inset-x-2 after:-bottom-[7px] after:h-0.5 after:bg-stamp sm:after:inset-x-3"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                <span className="sm:hidden">{item.short}</span>
                <span className="hidden sm:inline">{item.label}</span>
                {item.key === "seguidas" && <FollowedCount />}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center justify-end gap-2 sm:gap-6">
            {current !== "explorar" && <TopSearch />}
            {mode && <SyncStatus mode={mode} label={syncLabel} title={syncTitle} stale={stale} />}
            <AccountNav current={current} />
          </div>
        </div>
      </header>
      <AccountNotice />

      <main id="contenido" className="min-w-0 flex-1">
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
