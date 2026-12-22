import { TenderQuickView } from "@/components/tender-quick-view";
import { getTenderByCode } from "@/lib/data";
import { codeFromParam } from "@/lib/url";

/**
 * Vista rápida al abrir una licitación desde un listado (navegación dentro de la app). Una carga
 * directa o una recarga de la misma URL muestra la ficha completa con su estado HTTP real.
 */
export default async function QuickViewPage({ params }: { params: Promise<{ codigo: string }> }) {
  const code = codeFromParam((await params).codigo);
  const { tender, mode } = await getTenderByCode(code);
  if (!tender) {
    return (
      <div className="px-4 py-8 sm:px-6">
        <h2 id="vista-rapida-titulo" className="text-xl font-bold text-ink">
          Licitación no disponible
        </h2>
        <p className="mt-2 text-sm leading-6 text-ink-2">
          No encontramos la licitación <span className="num font-medium text-ink">{code}</span>. LicitaFoco sólo muestra lo
          publicado en los últimos 7 días.
        </p>
      </div>
    );
  }
  return <TenderQuickView tender={tender} mode={mode} now={new Date()} />;
}
