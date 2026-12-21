"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Formato de los códigos externos de Mercado Público (p. ej. 1234-56-LE26). */
const OFFICIAL_CODE = /^\d{1,10}-\d{1,6}-[A-Z0-9]{2,6}$/i;

function codeFromPath(pathname: string | null): string | null {
  const segment = pathname?.split("/").filter(Boolean)[1];
  if (!segment) return null;
  try {
    return decodeURIComponent(segment).trim().slice(0, 100);
  } catch {
    return null;
  }
}

/**
 * Explicación del 404 del detalle (F-3). La página no consulta la API: sólo ofrece el enlace a la
 * ficha oficial cuando el código tiene formato válido de Mercado Público.
 */
export function MissingTenderHelp() {
  const code = codeFromPath(usePathname());
  const official = code && OFFICIAL_CODE.test(code) && !code.toUpperCase().startsWith("DEMO");
  return (
    <>
      <p className="mt-3 text-sm leading-6 text-slate-700">
        {code ? (
          <>
            No encontramos la licitación <span className="font-mono">{code}</span> en LicitaFoco.
          </>
        ) : (
          "No encontramos esta licitación en LicitaFoco."
        )}{" "}
        LicitaFoco sólo muestra licitaciones publicadas durante los últimos 7 días; puede que el código no exista o que ya haya
        salido de esa ventana.
      </p>
      <div className="mt-5 flex flex-wrap gap-2">
        <Link href="/" className={cn(buttonVariants({ variant: "dark" }))}>
          Volver al buscador
        </Link>
        {official && (
          <a
            href={`https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=${encodeURIComponent(code)}`}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline" }))}
          >
            Buscar en Mercado Público <ExternalLink className="size-4" aria-hidden="true" />
            <span className="sr-only">(abre en una pestaña nueva)</span>
          </a>
        )}
      </div>
    </>
  );
}
