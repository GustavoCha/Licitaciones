import { CircleHelp, Compass, Database, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import type { DataMode } from "@/lib/types";

type AppShellProps = {
  children: ReactNode;
  mode: DataMode;
  syncLabel?: string;
};

export function AppShell({ children, mode, syncLabel }: AppShellProps) {
  return (
    <div className="min-h-dvh bg-[#eef5f4] lg:grid lg:grid-cols-[228px_minmax(0,1fr)] lg:grid-rows-[48px_minmax(0,1fr)]">
      <aside className="hidden px-4 py-5 lg:row-span-2 lg:flex lg:flex-col" aria-label="Navegación principal">
        <Logo />
        <nav className="mt-9 space-y-1">
          <Link
            href="/"
            aria-current="page"
            className="flex h-10 items-center gap-3 rounded-lg bg-slate-900/[0.07] px-3 text-sm font-semibold text-slate-950"
          >
            <Compass className="size-4 text-teal-700" strokeWidth={1.8} />
            Explorar licitaciones
          </Link>
          <a
            href="https://www.chilecompra.cl/api/"
            target="_blank"
            rel="noreferrer"
            className="flex h-10 items-center gap-3 rounded-lg px-3 text-sm text-slate-600 hover:bg-slate-900/[0.05] hover:text-slate-950"
          >
            <Database className="size-4" strokeWidth={1.8} />
            Fuente de datos
            <ExternalLink className="ml-auto size-3.5" />
          </a>
        </nav>
        <div className="mt-auto rounded-lg bg-white/55 p-3 text-xs leading-5 text-slate-600">
          <div className="mb-1 flex items-center gap-2 font-semibold text-slate-800">
            <CircleHelp className="size-4" />
            Ventana pública
          </div>
          Sólo licitaciones publicadas durante los últimos 7 días calendario en Chile.
        </div>
      </aside>

      <header className="flex h-14 items-center justify-between px-4 lg:col-start-2 lg:h-12 lg:px-6">
        <div className="lg:hidden">
          <Logo />
        </div>
        <p className="hidden text-xs font-medium text-slate-600 lg:block">Tu próxima oportunidad comienza aquí.</p>
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span
            className={`size-2 rounded-full ${mode === "live" ? "bg-emerald-600" : mode === "error" ? "bg-red-600" : "bg-amber-500"}`}
            aria-hidden="true"
          />
          <span className="sm:hidden">
            {mode === "demo" ? "Demo" : mode === "live" ? "En línea" : "Atención"}
          </span>
          <span className="hidden sm:inline">{syncLabel ?? "Estado de datos"}</span>
        </div>
      </header>

      <main className="min-w-0 bg-white lg:col-start-2 lg:row-start-2 lg:mb-2 lg:mr-2 lg:overflow-hidden lg:rounded-2xl lg:border lg:border-slate-200">
        {children}
      </main>
    </div>
  );
}
