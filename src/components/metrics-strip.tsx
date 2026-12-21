import type { DashboardMetrics } from "@/lib/types";

const COUNT = new Intl.NumberFormat("es-CL");

/**
 * Indicadores de la ventana pública (F-9). Cada etiqueta dice qué cuenta y sobre qué universo,
 * para que no se lean como totales del mercado.
 */
export function MetricsStrip({ metrics, windowLabel }: { metrics: DashboardMetrics; windowLabel: string }) {
  const values = [
    { label: "Publicadas en 7 días", value: metrics.recent, help: windowLabel },
    { label: "Reciben ofertas", value: metrics.open, help: "Publicadas en 7 días y aún abiertas" },
    { label: "Cierran en 48 horas", value: metrics.closingSoon, help: "Abiertas con cierre en menos de 48 h" },
    { label: "Publicadas hoy", value: metrics.publishedToday, help: "Desde las 00:00 h de Chile" },
  ];
  return (
    <section aria-labelledby="indicadores-titulo" className="overflow-hidden rounded-lg border border-slate-200">
      <h2 id="indicadores-titulo" className="sr-only">
        Indicadores de la ventana pública
      </h2>
      <dl className="grid grid-cols-2 gap-px bg-slate-200 sm:grid-cols-4">
        {values.map((item) => (
          <div key={item.label} className="bg-white px-3 py-3 sm:px-5 sm:py-4">
            <dt className="text-xs font-medium leading-4 text-slate-600 sm:text-sm">{item.label}</dt>
            <dd className="num mt-1 text-xl font-semibold tracking-[-0.02em] text-slate-950 sm:text-2xl">{COUNT.format(item.value)}</dd>
            <dd className="mt-1 text-xs leading-4 text-slate-600">{item.help}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
