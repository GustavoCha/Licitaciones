import { AlertTriangle, FlaskConical, Settings } from "lucide-react";

import type { DataMode } from "@/lib/types";
import { cn } from "@/lib/utils";

export function DataNotice({ mode, message, incidentId }: { mode: DataMode; message?: string; incidentId?: string }) {
  if (mode === "live") return null;
  const content = {
    demo: {
      icon: FlaskConical,
      title: "Modo demostración",
      text: "Los datos y códigos DEMO-* son ficticios. No se mezclan con información real ni enlazan a fichas oficiales.",
      className: "border-soon/30 bg-soon-tint text-ink",
      iconClass: "text-soon",
    },
    unconfigured: {
      icon: Settings,
      title: "Falta configurar la fuente de datos",
      text: "Agrega las variables de Supabase y ejecuta las migraciones y la carga inicial. Revisa SETUP.md para completar la conexión.",
      className: "border-soon/30 bg-soon-tint text-ink",
      iconClass: "text-soon",
    },
    error: {
      icon: AlertTriangle,
      title: "No fue posible cargar esta vista",
      text: message ?? "La consulta falló. Intenta nuevamente en unos minutos.",
      className: "border-due/30 bg-due-tint text-ink",
      iconClass: "text-due",
    },
  }[mode];
  if (!content) return null;
  const Icon = content.icon;
  return (
    <div className={cn("mb-4 flex gap-3 rounded-md border px-3 py-2.5 text-sm", content.className)} role={mode === "error" ? "alert" : "status"}>
      <Icon className={cn("mt-0.5 size-4 shrink-0", content.iconClass)} aria-hidden="true" />
      <p>
        <strong className="font-semibold">{content.title}.</strong> {content.text}
        {incidentId && (
          <>
            {" "}
            Código de incidente: <span className="num font-semibold">{incidentId}</span>.
          </>
        )}
      </p>
    </div>
  );
}
