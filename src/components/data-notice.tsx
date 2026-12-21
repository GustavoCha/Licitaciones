import { AlertTriangle, FlaskConical, Settings } from "lucide-react";

import type { DataMode } from "@/lib/types";

export function DataNotice({ mode, message, incidentId }: { mode: DataMode; message?: string; incidentId?: string }) {
  if (mode === "live") return null;
  const content = {
    demo: {
      icon: FlaskConical,
      title: "Modo demostración",
      text: "Los datos y códigos DEMO-* son ficticios. No se mezclan con información real ni enlazan a fichas oficiales.",
      className: "border-teal-200 bg-teal-50 text-teal-950",
    },
    unconfigured: {
      icon: Settings,
      title: "Falta configurar la fuente de datos",
      text: "Agrega las variables de Supabase y ejecuta las migraciones y la carga inicial. Revisa SETUP.md para completar la conexión.",
      className: "border-amber-200 bg-amber-50 text-amber-950",
    },
    error: {
      icon: AlertTriangle,
      title: "No fue posible cargar esta vista",
      text: message ?? "La consulta falló. Intenta nuevamente en unos minutos.",
      className: "border-red-200 bg-red-50 text-red-950",
    },
  }[mode];
  if (!content) return null;
  const Icon = content.icon;
  return (
    <div className={`mb-5 flex gap-3 rounded-lg border p-3 text-sm ${content.className}`} role={mode === "error" ? "alert" : "status"}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <p>
        <strong>{content.title}.</strong> {content.text}
        {incidentId && (
          <>
            {" "}
            Código de incidente: <span className="font-mono">{incidentId}</span>.
          </>
        )}
      </p>
    </div>
  );
}
