"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Dropdown } from "@/components/dropdown";
import { NotificationItem, useNotificationFeed } from "@/components/notifications-list";
import { cn } from "@/lib/utils";

/** Cuántos avisos caben en el panel; el resto queda en /avisos. */
const PANEL_LIMIT = 20;

/**
 * Campana del encabezado: abre un panel con los últimos avisos sin salir de la página. Cada aviso
 * lleva a la ficha de su licitación, y "Ver todos los avisos" a /avisos. Al abrirlo se cargan los
 * avisos y se marcan como leídos, igual que en /avisos.
 */
export function NotificationsBell({ unread, iconClass, active }: { unread: number; iconClass: string; active: boolean }) {
  const [opens, setOpens] = useState(0);
  const { state, fresh } = useNotificationFeed(opens > 0, opens);
  const now = new Date();
  const label = unread > 0 ? `Avisos, ${unread} sin leer` : "Avisos";

  return (
    <Dropdown className="sm:relative" onToggle={(open) => open && setOpens((count) => count + 1)}>
      <summary
        aria-label={label}
        title="Avisos"
        className={cn(iconClass, "cursor-pointer list-none [&::-webkit-details-marker]:hidden", active && "text-ink")}
      >
        <Bell className="size-5" aria-hidden="true" />
        {unread > 0 && (
          <span
            aria-hidden="true"
            className="num absolute right-0.5 top-1 inline-flex min-w-5 items-center justify-center rounded-full bg-due px-1 text-[11px] font-bold leading-5 text-white"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </summary>

      <div
        role="dialog"
        aria-label="Avisos"
        className="fixed inset-x-2 top-[3.75rem] z-50 flex max-h-[calc(100dvh-4.5rem)] flex-col overflow-hidden rounded-lg border border-ink-3/40 bg-white sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[min(36rem,calc(100dvh-6rem))] sm:w-[26rem]"
      >
        <div className="flex items-baseline justify-between gap-3 border-b border-rule px-4 py-3">
          <p className="text-[15px] font-semibold text-ink">Avisos</p>
          {fresh.size > 0 && (
            <p className="num text-sm text-ink-2">{fresh.size === 1 ? "1 nuevo" : `${fresh.size} nuevos`}</p>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {state.status === "loading" && (
            <p role="status" className="px-4 py-6 text-sm text-ink-2">
              Cargando tus avisos…
            </p>
          )}
          {state.status === "error" && (
            <p role="alert" className="px-4 py-6 text-sm leading-6 text-ink">
              No pudimos cargar tus avisos. Intenta nuevamente en unos minutos.
            </p>
          )}
          {state.status === "ready" && state.items.length === 0 && (
            <div className="px-4 py-6">
              <p className="text-[15px] font-semibold text-ink">Sin avisos por ahora</p>
              <p className="mt-1 text-sm leading-6 text-ink-2">
                Te avisamos aquí cuando cambie el plazo o el estado de lo que sigues, y antes de su cierre.
              </p>
              <Link
                href="/seguidas"
                className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-stamp underline-offset-4 hover:underline"
              >
                Ver tus seguidas
              </Link>
            </div>
          )}
          {state.status === "ready" && state.items.length > 0 && (
            <ul className="divide-y divide-rule-soft">
              {state.items.slice(0, PANEL_LIMIT).map((item) => (
                <NotificationItem key={item.id} item={item} fresh={fresh.has(item.id)} now={now} compact />
              ))}
            </ul>
          )}
        </div>

        <Link
          href="/avisos"
          className="flex min-h-11 items-center justify-center border-t border-rule px-4 text-sm font-semibold text-stamp hover:bg-stamp-tint"
        >
          Ver todos los avisos
        </Link>
      </div>
    </Dropdown>
  );
}
