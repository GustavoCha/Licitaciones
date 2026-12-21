"use client";

import { Check, Copy, EyeOff, Share2, Star } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import {
  FOLLOW_LIMIT,
  toggleDiscarded,
  toggleFollowed,
  useDiscarded,
  useFollowed,
  usePreviousVisit,
} from "@/lib/browser-store";
import { cn } from "@/lib/utils";

const ACTION =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8";

function useFlash(): [string | null, (message: string) => void] {
  const [message, setMessage] = useState<string | null>(null);
  return [
    message,
    (next: string) => {
      setMessage(next);
      window.setTimeout(() => setMessage(null), 2500);
    },
  ];
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function FollowButton({ code, className, compact = false }: { code: string; className?: string; compact?: boolean }) {
  const followed = useFollowed().includes(code);
  const [message, flash] = useFlash();
  return (
    <>
      <button
        type="button"
        aria-pressed={followed}
        onClick={() => {
          if (!toggleFollowed(code)) flash(`Puedes seguir hasta ${FOLLOW_LIMIT} licitaciones.`);
          else flash(followed ? "Dejaste de seguir esta licitación." : "Agregada a tus licitaciones seguidas.");
        }}
        className={cn(ACTION, followed && "text-teal-800", className)}
        title={compact ? (followed ? "Siguiendo" : "Seguir") : undefined}
      >
        <Star className={cn("size-4", followed && "fill-teal-700 text-teal-700")} aria-hidden="true" />
        <span className={compact ? "sr-only" : undefined}>{followed ? "Siguiendo" : "Seguir"}</span>
      </button>
      <span role="status" className="sr-only">
        {message}
      </span>
    </>
  );
}

/** Acciones por fila (UX-7): seguir, descartar, copiar código y compartir. */
export function TenderRowActions({ code, title, path }: { code: string; title: string; path: string }) {
  const [message, flash] = useFlash();
  const share = async () => {
    const url = new URL(path, window.location.origin).toString();
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text: `${title} (${code})`, url });
        return;
      } catch {
        // Cancelado por la persona o no disponible: se copia el enlace.
      }
    }
    flash((await copyText(url)) ? "Enlace copiado." : "No se pudo copiar el enlace.");
  };
  return (
    <div className="flex flex-wrap items-center gap-1">
      <FollowButton code={code} />
      <button type="button" onClick={() => toggleDiscarded(code)} className={ACTION}>
        <EyeOff className="size-4" aria-hidden="true" />
        Descartar
      </button>
      <button
        type="button"
        onClick={async () => flash((await copyText(code)) ? "Código copiado." : "No se pudo copiar el código.")}
        className={ACTION}
        title="Copiar código"
      >
        {message === "Código copiado." ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        <span className="sr-only">Copiar código {code}</span>
      </button>
      <button type="button" onClick={share} className={ACTION} title="Compartir">
        <Share2 className="size-4" aria-hidden="true" />
        <span className="sr-only">Compartir</span>
      </button>
      <span role="status" className="text-xs text-slate-600">
        {message}
      </span>
    </div>
  );
}

/** Una licitación descartada se colapsa en su lugar (G-3): no cambia totales ni paginación. */
export function DiscardableCard({ code, title, children }: { code: string; title: string; children: ReactNode }) {
  const discarded = useDiscarded().includes(code);
  if (!discarded) return <>{children}</>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm text-slate-600 sm:px-5" data-discarded="true">
      <p className="min-w-0 truncate">
        Descartaste <span className="font-medium text-slate-800">{title}</span>
      </p>
      <button
        type="button"
        onClick={() => toggleDiscarded(code)}
        className="inline-flex min-h-11 items-center rounded px-2 font-semibold text-teal-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 lg:min-h-8"
      >
        Deshacer
      </button>
    </div>
  );
}

/** Marca lo que LicitaFoco vio por primera vez después de tu visita anterior (G-2). */
export function NewSinceVisitBadge({ firstSeenAt }: { firstSeenAt: string | null | undefined }) {
  const previous = usePreviousVisit();
  if (!previous || !firstSeenAt || firstSeenAt <= previous) return null;
  return <Badge className="bg-teal-50 text-teal-900 ring-1 ring-inset ring-teal-200">Nueva desde tu última visita</Badge>;
}
