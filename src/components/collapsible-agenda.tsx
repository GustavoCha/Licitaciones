"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { useState, type ReactNode } from "react";

import { AGENDA_COOKIE, AGENDA_HIDDEN, PREFERENCE_MAX_AGE } from "@/lib/preferences";

const DAYS_ID = "agenda-dias";

function rememberCollapsed(collapsed: boolean) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = collapsed
    ? `${AGENDA_COOKIE}=${AGENDA_HIDDEN}; path=/; max-age=${PREFERENCE_MAX_AGE}; samesite=lax${secure}`
    : `${AGENDA_COOKIE}=; path=/; max-age=0; samesite=lax${secure}`;
}

/**
 * Marco de la agenda de cierres con un botón para ocultarla. La preferencia queda en una cookie
 * para que la portada ya llegue plegada en la próxima visita; plegada muestra un resumen de una línea.
 */
export function CollapsibleAgenda({
  initialCollapsed,
  note,
  collapsedNote,
  action,
  children,
}: {
  initialCollapsed: boolean;
  /** Texto de ayuda con la agenda visible. */
  note: ReactNode;
  /** Resumen de una línea con la agenda oculta. */
  collapsedNote: ReactNode;
  /** Acción siempre visible (p. ej. quitar el filtro de fecha). */
  action?: ReactNode;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    rememberCollapsed(next);
  };

  return (
    <section aria-labelledby="agenda-titulo">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-0.5">
          <h2 id="agenda-titulo" className="text-base font-semibold text-ink">
            Agenda de cierres
          </h2>
          <div className="text-sm text-ink-2">{collapsed ? collapsedNote : note}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          <button
            type="button"
            onClick={toggle}
            aria-expanded={!collapsed}
            aria-controls={DAYS_ID}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-ink-2 hover:bg-paper hover:text-ink lg:min-h-8"
          >
            {collapsed ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronUp className="size-4" aria-hidden="true" />}
            {collapsed ? "Mostrar" : "Ocultar"}
            <span className="sr-only"> agenda</span>
          </button>
        </div>
      </div>
      <div id={DAYS_ID} hidden={collapsed}>
        {children}
      </div>
    </section>
  );
}
