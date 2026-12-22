import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { TENDER_TYPES } from "@/lib/glossary";

export const metadata: Metadata = {
  title: "Cómo funciona",
  description:
    "De dónde vienen los datos de LicitaFoco, cada cuánto se actualizan, cómo se buscan y clasifican las licitaciones y qué limitaciones tienen.",
  alternates: { canonical: "/metodologia" },
};

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="border-t border-rule py-6 first:border-t-0">
      <h2 id={id} className="text-lg font-semibold text-ink">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-[15px] leading-7 text-ink-2">{children}</div>
    </section>
  );
}

export default function MethodologyPage() {
  return (
    <AppShell current="metodologia">
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[820px] px-4 py-7 sm:px-6 lg:px-8">
          <h1 className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">
            Cómo funciona LicitaFoco
          </h1>
          <p className="mt-3 text-[15px] leading-7 text-ink-2">
            LicitaFoco reúne las licitaciones públicas recientes de Chile y las ordena por lo que más importa al postular: cuándo
            cierran. Es una herramienta independiente: la fuente oficial es siempre Mercado Público.
          </p>
        </div>
      </div>
      <article className="mx-auto w-full max-w-[820px] px-4 py-4 sm:px-6 lg:px-8">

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
            Licitaciones y compras ágiles se actualizan por separado. La portada indica hace cuánto fue la última
            actualización exitosa del tipo de compra que estás viendo (en «Todas», la más antigua de las dos). Si los datos
            tienen más de dos horas, verás un aviso.
          </p>
        </Section>

        <Section id="busqueda" title="Cómo buscar">
          <ul className="list-disc space-y-1 pl-5">
            <li>La búsqueda entiende español: no importan las tildes y encuentra variaciones («computador» encuentra «computadores»).</li>
            <li>
              Usa comillas para una frase exacta (<code>&quot;aseo industrial&quot;</code>) y un guion para excluir una palabra
              (<code>aseo -arriendo</code>).
            </li>
            <li>
              También se buscan sinónimos habituales en compras públicas: «página web» encuentra «sitio web», «aseo» encuentra
              «limpieza» y «mantención» encuentra «mantenimiento». Lo que escribas entre comillas se busca tal cual, sin sinónimos.
            </li>
            <li>
              Se exigen todas las palabras. Si ninguna compra las tiene todas, verás las que tienen alguna, con un aviso sobre la
              lista.
            </li>
            <li>Se busca en el nombre, los productos solicitados, la descripción y el organismo. Cada resultado indica dónde coincidió.</li>
            <li>
              Con texto de búsqueda, los resultados se ordenan por relevancia: primero lo que coincide con lo que escribiste y después
              lo que coincide por un sinónimo; pesa más una coincidencia en el nombre que en la descripción.
            </li>
            <li>
              De muchas compras ágiles sólo tenemos el nombre: su descripción y sus productos se descargan de a una y de forma
              gradual, así que algunas se encuentran sólo por el nombre.
            </li>
          </ul>
        </Section>

        <Section id="herramientas" title="Agenda, vista rápida y seguimiento">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              La <strong>agenda de cierres</strong> de la portada cuenta cuántas licitaciones de tu búsqueda cierran cada uno de los
              próximos 14 días. Elige un día para ver sólo esas.
            </li>
            <li>
              Las listas de <strong>región, área y tipo</strong> muestran cuántas hay en cada opción con los demás filtros que elegiste.
            </li>
            <li>
              Al abrir una licitación desde el listado se muestra una <strong>vista rápida</strong>; Esc o «Atrás» la cierran sin perder
              tu lugar. La ficha completa sigue en su propia dirección.
            </li>
            <li>
              En <strong>Seguidas</strong> ordenas tus licitaciones por etapa (por revisar, preparando oferta, oferta enviada), anotas
              pendientes y descargas sus plazos para tu calendario.
            </li>
            <li>
              Atajo de teclado: <kbd className="rounded border border-rule bg-paper px-1.5 text-sm">/</kbd> lleva al buscador.
            </li>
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
                <dt className="num font-semibold text-ink">{code}</dt>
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
            No hay cuentas. Tus licitaciones seguidas, sus etapas y notas, las descartadas, tus búsquedas recientes y la fecha de
            tu última visita se guardan sólo en este navegador. LicitaFoco no guarda nombres, RUT, correos ni teléfonos de funcionarios o
            proveedores que puedan venir en los datos de origen.
          </p>
        </Section>
      </article>
    </AppShell>
  );
}
