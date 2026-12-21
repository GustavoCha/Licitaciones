import Link from "next/link";

import { EventBadges } from "@/components/event-badges";
import { DiscardableCard, FollowButton, NewSinceVisitBadge } from "@/components/tender-actions";
import { ClosingBadge, StatusBadge, tenderPath } from "@/components/tender-list";
import { formatDate, formatDeadline, formatMoney } from "@/lib/time";
import type { Tender } from "@/lib/types";

/**
 * Vista de tabla (UX-6) para revisar muchas licitaciones rápido. Es una tabla nativa con
 * encabezados; en pantallas angostas se desplaza horizontalmente dentro de su marco (`relative`
 * para que los textos `sr-only`, con posición absoluta, no ensanchen la página).
 */
export function TenderTable({ items, now = new Date() }: { items: Tender[]; now?: Date }) {
  return (
    <>
      <p className="mb-2 text-xs text-slate-600 lg:hidden">Desliza la tabla hacia el lado para ver publicación, cierre y monto.</p>
      <div className="relative overflow-x-auto rounded-lg border border-slate-200 bg-white" tabIndex={0} aria-label="Resultados en tabla (desplazable)">
        <table className="w-full min-w-[760px] border-collapse text-left text-sm">
          <caption className="sr-only">Licitaciones encontradas</caption>
          <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
            <tr>
              <th scope="col" className="px-3 py-2.5">Licitación</th>
              <th scope="col" className="px-3 py-2.5">Organismo y región</th>
              <th scope="col" className="px-3 py-2.5">Publicada</th>
              <th scope="col" className="px-3 py-2.5">Cierre</th>
              <th scope="col" className="px-3 py-2.5 text-right">Monto estimado</th>
              <th scope="col" className="px-3 py-2.5"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="max-w-[320px] px-3 py-3">
                  <DiscardableCard code={item.externalCode} title={item.title}>
                    <div className="mb-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge statusCode={item.statusCode} status={item.status} />
                      <span className="font-mono text-xs text-slate-600">{item.externalCode}</span>
                      <NewSinceVisitBadge firstSeenAt={item.firstSeenAt} />
                      <EventBadges events={item.recentEvents} />
                    </div>
                    <Link
                      href={tenderPath(item.externalCode)}
                      className="font-semibold leading-5 text-slate-950 hover:text-teal-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      {item.title}
                    </Link>
                  </DiscardableCard>
                </td>
                <td className="px-3 py-3 text-slate-700">
                  <span className="block">{item.organizationName ?? "Organismo no informado"}</span>
                  <span className="block text-xs text-slate-600">{item.region ?? "Región no informada"}</span>
                </td>
                <td className="num whitespace-nowrap px-3 py-3 text-slate-700">{formatDate(item.publishedAt)}</td>
                <td className="px-3 py-3">
                  <span className="num block whitespace-nowrap text-slate-800">{formatDeadline(item.closingAt, now)}</span>
                  {(item.statusCode === 5 || item.closingAt) && (
                    <span className="mt-1 inline-block">
                      <ClosingBadge closingAt={item.closingAt} now={now} />
                    </span>
                  )}
                </td>
                <td className="num whitespace-nowrap px-3 py-3 text-right font-semibold text-slate-950">
                  {formatMoney(item.estimatedAmount, item.currency, item.amountVisibility)}
                </td>
                <td className="px-2 py-2">
                  <FollowButton code={item.externalCode} compact />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
