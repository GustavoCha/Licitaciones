import type { DashboardMetrics } from "@/lib/types";

export function MetricsStrip({ metrics }: { metrics: DashboardMetrics }) {
  const values = [
    { label: "Publicadas en 7 días", value: metrics.recent, help: "Ventana calendario de Chile" },
    { label: "Abiertas ahora", value: metrics.open, help: "Recibiendo ofertas" },
    { label: "Cierran en 48 horas", value: metrics.closingSoon, help: "Requieren atención" },
  ];
  return (
    <section aria-label="Indicadores de licitaciones" className="grid grid-cols-3 rounded-lg border border-slate-200 bg-white">
      {values.map((item, index) => (
        <div
          key={item.label}
          className={`px-3 py-3 sm:px-5 sm:py-4 ${index > 0 ? "border-l border-slate-200" : ""}`}
        >
          <p className="text-xs font-medium leading-4 text-slate-600 sm:text-sm">{item.label}</p>
          <p className="num mt-1 text-xl font-semibold tracking-[-0.02em] text-slate-950 sm:text-2xl">{item.value}</p>
          <p className="mt-1 hidden text-xs text-slate-500 sm:block">{item.help}</p>
        </div>
      ))}
    </section>
  );
}
