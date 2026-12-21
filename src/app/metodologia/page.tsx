import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { SourceFooter } from "@/components/source-footer";
import { TENDER_TYPES } from "@/lib/glossary";

export const metadata: Metadata = {
  title: "Cómo funciona",
  description:
    "De dónde vienen los datos de LicitaFoco, cada cuánto se actualizan, cómo se buscan y clasifican las licitaciones y qué limitaciones tienen.",
  alternates: { canonical: "/metodologia" },
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-slate-200 py-6">
      <h2 id={id} className="text-lg font-semibold text-slate-950">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-slate-700">{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <AppShell current="metodologia">
      <article className="mx-auto w-full max-w-[820px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-slate-950">Cómo funciona LicitaFoco</h1>
        <p className="mt-2 text-[15px] leading-7 text-slate-700">
          LicitaFoco reúne las licitaciones públicas recientes de Chile para que encuentres oportunidades rápido. Es una
          herramienta independiente: la fuente oficial es siempre Mercado Público.
        </p>

        <Section id="ventana" title="Qué licitaciones aparecen">
          <p>
            Las publicadas en Mercado Público durante los <strong>últimos 7 días calendario</strong>, contando hoy, en hora
            de Chile. Una licitación publicada antes deja de aparecer aunque siga abierta; si la sigues, la verás en
            «Seguidas» con un enlace a la ficha oficial.
          </p>
          <p>
            La fecha de publicación es la que informa Mercado Público como <em>FechaPublicacion</em>. Nunca se usa la fecha
            de creación del borrador.
          </p>
        </Section>

        <Section id="actualizacion" title="Cada cuánto se actualiza">
          <p>
            Cada hora se consulta la API pública de Mercado Público. Primero se revisa el listado de licitaciones activas
            para detectar cambios de estado o de cierre; luego se buscan las publicaciones nuevas y se descarga su detalle
            (productos, montos, fechas y condiciones). Una ficha sin cambios se vuelve a revisar completa cada 72 horas.
          </p>
          <p>
            La portada indica hace cuánto fue la última actualización exitosa. Si los datos tienen más de dos horas, verás
            un aviso.
          </p>
        </Section>

        <Section id="busqueda" title="Cómo buscar">
          <ul className="list-disc space-y-1 pl-5">
            <li>La búsqueda entiende español: no importan las tildes y encuentra variaciones («computador» encuentra «computadores»).</li>
            <li>
              Usa comillas para una frase exacta (<code>&quot;aseo industrial&quot;</code>) y un guion para excluir una palabra
              (<code>aseo -arriendo</code>).
            </li>
            <li>Se busca en el nombre, los productos solicitados, la descripción y el organismo. Cada resultado indica dónde coincidió.</li>
            <li>Con texto de búsqueda, los resultados se ordenan por relevancia: pesa más una coincidencia en el nombre que en la descripción.</li>
          </ul>
        </Section>

        <Section id="montos" title="Montos y monedas">
          <p>
            El monto es la estimación que publica el organismo. «No informado» significa que la ficha no trae monto;
            «No publicado por el organismo» significa que el organismo decidió no mostrarlo. Ninguno de los dos se trata como
            cero. Los montos se muestran en su moneda original (pesos, UF, UTM, dólares o euros); no se convierten.
          </p>
        </Section>

        <Section id="clasificacion" title="Áreas de negocio y categorías">
          <p>
            Cada producto solicitado trae un código UNSPSC, el clasificador oficial. LicitaFoco agrupa esos códigos en áreas
            de negocio (por ejemplo, «Aseo y mantenimiento»). Si ningún código corresponde a un área, la licitación aparece
            como «Sin clasificar». En la ficha puedes ver qué código motivó cada área.
          </p>
        </Section>

        <Section id="cambios" title="Cambios detectados">
          <p>
            Desde que LicitaFoco registra una licitación, compara cada actualización con la anterior y marca los cambios de
            plazo, estado, monto o productos (por ejemplo, «Plazo extendido»). Los cambios anteriores a ese registro no se
            conocen.
          </p>
        </Section>

        <Section id="tipos" title="Tipos de licitación">
          <p>Según el diccionario de datos de ChileCompra (los umbrales en UTM pueden actualizarse por normativa):</p>
          <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[64px_minmax(0,1fr)]">
            {Object.entries(TENDER_TYPES).map(([code, label]) => (
              <div key={code} className="contents">
                <dt className="font-mono font-semibold text-slate-900">{code}</dt>
                <dd>{label}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section id="limitaciones" title="Limitaciones">
          <ul className="list-disc space-y-1 pl-5">
            <li>Los plazos y antecedentes pueden cambiar. Confirma siempre en la ficha oficial antes de ofertar.</li>
            <li>
              Para algunos códigos, Mercado Público no entrega el detalle (responde con un error interno). LicitaFoco lo
              reintenta con esperas crecientes; mientras tanto, esa licitación no aparece en los resultados.
            </li>
            <li>La API pública de licitaciones no incluye Compra Ágil, Convenio Marco ni órdenes de compra.</li>
          </ul>
        </Section>

        <Section id="privacidad" title="Privacidad">
          <p>
            No hay cuentas. Tus licitaciones seguidas, las descartadas, tus búsquedas recientes y la fecha de tu última visita
            se guardan sólo en este navegador. LicitaFoco no guarda nombres, RUT, correos ni teléfonos de funcionarios o
            proveedores que puedan venir en los datos de origen.
          </p>
        </Section>
        <SourceFooter />
      </article>
    </AppShell>
  );
}
