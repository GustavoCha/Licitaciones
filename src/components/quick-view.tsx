"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/**
 * Vista rápida de una licitación sobre el listado (ruta interceptada). Usa `<dialog>` modal: el
 * navegador atrapa el foco, Esc cierra y el resto de la página queda inerte. Cerrar vuelve atrás en
 * el historial, así que el listado conserva su scroll y sus filtros; al recargar, la misma URL
 * muestra la ficha completa.
 */
export function QuickView({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closing = useRef(false);
  const router = useRouter();

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    router.back();
  };

  return (
    <dialog
      ref={dialog}
      className="quick-view"
      aria-labelledby="vista-rapida-titulo"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClose={close}
      onClick={(event) => {
        // Un clic en el fondo (fuera de la hoja) llega con el propio <dialog> como destino.
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-rule px-4 sm:px-6">
          <p className="text-sm font-medium text-ink-2">Vista rápida</p>
          <button
            type="button"
            onClick={close}
            className="inline-flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-paper hover:text-ink"
            aria-label="Cerrar vista rápida"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      </div>
    </dialog>
  );
}
