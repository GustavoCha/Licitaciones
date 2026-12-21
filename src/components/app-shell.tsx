import { BookOpen, CircleHelp, Compass, Database, ExternalLink, Star } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import type { DataMode } from "@/lib/types";

type AppShellProps = {
  children: ReactNode;
  mode?: DataMode;
  syncLabel?: string;
  /** Texto completo del estado (fecha exacta), para lectores de pantalla y `title`. */
  syncTitle?: string;
  current?: "explorar" | "seguidas" | "metodologia" | "otra";
};

const NAV = [
  { key: "explorar", href: "/" as Route, label: "Explorar licitaciones", icon: Compass },
  { key: "seguidas", href: "/seguidas" as Route, label: "Seguidas", icon: Star },
  { key: "metodologia", href: "/metodologia" as Route, label: "Cómo funciona", icon: BookOpen },
] as const;

export function AppShell({ children, mode, syncLabel, syncTitle, current = "explorar" }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-[#eef5f4] lg:grid lg:grid-cols-[228px_minmax(0,1fr)] lg:grid-rows-[48px_minmax(0,1fr)]">
      <aside className="hidden px-4 py-5 lg:row-span-2 lg:flex lg:flex-col" aria-label="Navegación principal">
        <Logo />
        <nav className="mt-9 space-y-1">
          {NAV.map((item) => (
            <Link
              key={item.key}
              href={item.href}
              aria-current={current === item.key ? "page" : undefined}
              className={`flex h-10 items-center gap-3 rounded-lg px-3 text-sm ${current === item.key ? "bg-slate-900/[0.07] font-semibold text-slate-950" : "text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-950"}`}
            >
              <item.icon className={`size-4 ${current === item.key ? "text-teal-700" : ""}`} strokeWidth={1.8} aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <a
            href="https://www.chilecompra.cl/api/"
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-950"
          >
            <Database className="size-4" strokeWidth={1.8} aria-hidden="true" />
            Fuente de datos
            <ExternalLink className="ml-auto size-3.5" aria-hidden="true" />
            <span className="sr-only">(abre en una pestaña nueva)</span>
          </a>
        </nav>
        <div className="mt-auto rounded-lg bg-white/55 p-3 text-xs leading-5 text-slate-600">
          <div className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
            <CircleHelp className="size-4" aria-hidden="true" />
            Ventana pública
          </div>
          Sólo licitaciones publicadas durante los últimos 7 días calendario, en hora de Chile.
        </div>
      </aside>

      <header className="flex h-14 items-center justify-between px-4 lg:col-start-2 lg:h-12 lg:px-6">
        <div className="flex items-center gap-1 lg:hidden">
          <Logo compact />
          <nav aria-label="Navegación" className="flex">
            {NAV.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                aria-current={current === item.key ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded px-2 text-sm ${current === item.key ? "font-semibold text-slate-950" : "text-slate-600"}`}
              >
                {item.key === "explorar" ? "Explorar" : item.key === "seguidas" ? "Seguidas" : "Ayuda"}
              </Link>
            ))}
          </nav>
        </div>
        <p className="hidden text-xs font-medium text-slate-600 lg:block">Tu próxima oportunidad comienza aquí.</p>
        {mode && (
          <div className="flex items-center gap-2 text-xs text-slate-600" title={syncTitle}>
            <span
              className={`size-2 rounded-full ${mode === "live" ? "bg-emerald-600" : mode === "error" ? "bg-red-600" : "bg-amber-500"}`}
              aria-hidden="true"
            />
            <span className="sm:hidden">{mode === "demo" ? "Demo" : mode === "live" ? "En línea" : "Atención"}</span>
            <span className="hidden sm:inline">{syncLabel ?? "Estado de datos"}</span>
          </div>
        )}
      </header>

      <main
        id="contenido"
        className="min-w-0 bg-white lg:col-start-2 lg:row-start-2 lg:mb-2 lg:mr-2 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-slate-200"
      >
        {children}
      </main>
    </div>
  );
}
