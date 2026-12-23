"use client";

import { Bell, CalendarClock, CircleCheck, CircleDollarSign, Clock } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import type { AccountNotification } from "@/lib/account";
import { setUnread, useAccount } from "@/lib/account-client";
import { describeNotification, mechanismLabel, type NotificationTone } from "@/lib/notifications";
import { formatAge } from "@/lib/time";
import { cn } from "@/lib/utils";

export type NotificationFeedState =
  | { status: "loading" }
  | { status: "ready"; items: AccountNotification[] }
  | { status: "error"; incidentId: string | null };

const TONE: Record<NotificationTone, string> = {
  due: "text-due",
  soon: "text-soon",
  done: "text-ink",
  neutral: "text-ink",
};

function KindIcon({ kind, className }: { kind: AccountNotification["kind"]; className?: string }) {
  const Icon =
    kind === "closing_soon" ? Clock : kind === "status_changed" ? CircleCheck : kind === "amount_changed" ? CircleDollarSign : CalendarClock;
  return <Icon className={className} aria-hidden="true" />;
}

/** Un aviso: toda la fila lleva a la ficha de la licitación. */
export function NotificationItem({
  item,
  fresh,
  now,
  compact = false,
}: {
  item: AccountNotification;
  fresh: boolean;
  now: Date;
  compact?: boolean;
}) {
  const text = describeNotification(item);
  return (
    <li>
      <Link
        href={`/licitaciones/${encodeURIComponent(item.externalCode)}` as `/licitaciones/${string}`}
        className={cn(
          "group flex gap-3 px-4 [outline-offset:-2px]",
          compact ? "py-3" : "py-3.5",
          fresh ? "bg-stamp-tint/60 hover:bg-stamp-tint" : "hover:bg-paper",
        )}
      >
        <KindIcon kind={item.kind} className={cn("mt-0.5 size-5 shrink-0", TONE[text.tone])} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-[15px] font-semibold leading-snug", TONE[text.tone])}>
            {text.headline}
            {fresh && <span className="ml-2 rounded bg-stamp px-1.5 py-0.5 align-middle text-[11px] font-bold text-white">Nuevo</span>}
          </p>
          <p
            className={cn(
              "mt-0.5 text-sm leading-snug text-ink group-hover:text-stamp group-hover:underline group-hover:decoration-1 group-hover:underline-offset-2",
              compact && "line-clamp-2",
            )}
          >
            {item.title ?? item.externalCode}
          </p>
          {text.detail && <p className="mt-1 text-sm text-ink-2">{text.detail}</p>}
          <p className="num mt-1 text-xs text-ink-3">
            {mechanismLabel(item.mechanism)} {item.externalCode}, {formatAge(item.createdAt, now)}
          </p>
        </div>
      </Link>
    </li>
  );
}

/**
 * Carga los avisos de la cuenta cuando `active` es verdadero, y de nuevo cada vez que cambia
 * `reload`. Al cargarlos los marca como leídos; los que estaban sin leer quedan en `fresh` hasta
 * la siguiente carga, para seguir mostrando la marca "Nuevo".
 */
export function useNotificationFeed(active: boolean, reload = 0) {
  const [state, setState] = useState<NotificationFeedState>({ status: "loading" });
  const [fresh, setFresh] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    fetch("/api/cuenta/avisos", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json()) as { items?: AccountNotification[]; incidentId?: string };
        if (!response.ok) {
          setState({ status: "error", incidentId: body.incidentId ?? null });
          return;
        }
        const items = body.items ?? [];
        setState({ status: "ready", items });
        const unread = items.filter((item) => !item.readAt).map((item) => item.id);
        setFresh(new Set(unread));
        if (unread.length) {
          const marked = await fetch("/api/cuenta/avisos", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ all: true }),
          });
          if (marked.ok) setUnread(0);
        }
      })
      .catch((error: unknown) => {
        if (!(error instanceof DOMException && error.name === "AbortError")) setState({ status: "error", incidentId: null });
      });
    return () => controller.abort();
  }, [active, reload]);

  return { state, fresh };
}

/**
 * Avisos de la cuenta, en página completa. Al abrirlos se marcan como leídos; los que estaban sin
 * leer conservan la marca "Nuevo" mientras la página siga abierta.
 */
export function NotificationsList() {
  const account = useAccount();
  const signed = account.status === "signed";
  const { state, fresh } = useNotificationFeed(signed);

  if (account.status === "loading") return <p className="text-sm text-ink-2" role="status">Cargando…</p>;
  if (account.status === "disabled" || account.status === "error") {
    return (
      <p className="rounded-lg border border-rule bg-white p-4 text-sm text-ink" role="alert">
        Los avisos no están disponibles en este momento.
      </p>
    );
  }
  if (account.status === "anon") {
    return (
      <div className="rounded-lg border border-dashed border-rule bg-white px-6 py-14 text-center">
        <Bell className="mx-auto size-6 text-ink-3" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold text-ink">Ingresa para recibir avisos</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-2">
          Con una cuenta te avisamos cuando se amplía un plazo, cambia el estado o se acerca el cierre de lo que sigues.
        </p>
        <Link
          href="/ingresar?volver=/avisos"
          className="mt-4 inline-flex min-h-11 items-center rounded-md bg-stamp px-4 text-sm font-semibold text-white hover:bg-stamp-strong"
        >
          Ingresar
        </Link>
      </div>
    );
  }
  if (state.status === "loading") return <p className="text-sm text-ink-2" role="status">Cargando tus avisos…</p>;
  if (state.status === "error") {
    return (
      <p className="rounded-lg border border-due/30 bg-due-tint p-4 text-sm text-ink" role="alert">
        No pudimos cargar tus avisos. Intenta nuevamente en unos minutos.
        {state.incidentId ? ` Código de incidente: ${state.incidentId}.` : ""}
      </p>
    );
  }
  if (!state.items.length) {
    return (
      <div className="rounded-lg border border-dashed border-rule bg-white px-6 py-14 text-center">
        <Bell className="mx-auto size-6 text-ink-3" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-semibold text-ink">Sin avisos por ahora</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-2">
          Cuando cambie el plazo o el estado de algo que sigues, o falten menos de 48 horas para su cierre, aparecerá aquí.
        </p>
        <Link href="/seguidas" className="mt-4 inline-flex min-h-11 items-center text-sm font-semibold text-stamp underline-offset-4 hover:underline">
          Ver tus seguidas
        </Link>
      </div>
    );
  }
  const now = new Date();
  return (
    <ul className="divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-white">
      {state.items.map((item) => (
        <NotificationItem key={item.id} item={item} fresh={fresh.has(item.id)} now={now} />
      ))}
    </ul>
  );
}
