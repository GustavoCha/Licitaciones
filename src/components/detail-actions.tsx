"use client";

import { CalendarPlus, Check, Copy, MessageCircle, Share2 } from "lucide-react";
import { useState } from "react";

import { FollowButton } from "@/components/tender-actions";

const ACTION =
  "inline-flex min-h-11 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600";

/** Acciones de la ficha (§6.4): seguir, copiar código, compartir, WhatsApp y calendario. */
export function DetailActions({
  code,
  title,
  url,
  calendarHref,
}: {
  code: string;
  title: string;
  url: string;
  calendarHref: string | null;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const flash = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 2500);
  };
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(done);
    } catch {
      flash("No se pudo copiar.");
    }
  };
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${title} (${code})\n${url}`)}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FollowButton code={code} className="gap-2 border border-slate-300 bg-white px-3 lg:min-h-11" />
      <button type="button" className={ACTION} onClick={() => copy(code, "Código copiado.")}>
        {message === "Código copiado." ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
        Copiar código
      </button>
      <button
        type="button"
        className={ACTION}
        onClick={async () => {
          if (typeof navigator.share === "function") {
            try {
              await navigator.share({ title, url });
              return;
            } catch {
              // Cancelado: se copia el enlace.
            }
          }
          await copy(url, "Enlace copiado.");
        }}
      >
        <Share2 className="size-4" aria-hidden="true" />
        Compartir
      </button>
      <a className={ACTION} href={whatsapp} target="_blank" rel="noreferrer">
        <MessageCircle className="size-4" aria-hidden="true" />
        WhatsApp
        <span className="sr-only">(abre en una pestaña nueva)</span>
      </a>
      {calendarHref && (
        <a className={ACTION} href={calendarHref} download>
          <CalendarPlus className="size-4" aria-hidden="true" />
          Agregar al calendario
        </a>
      )}
      <span role="status" className="text-sm text-slate-600">
        {message}
      </span>
    </div>
  );
}
