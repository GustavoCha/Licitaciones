import { Building2, CalendarClock, MapPin } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatDate, formatMoney, timeRemaining } from "@/lib/time";
import type { Tender } from "@/lib/types";

function statusClass(statusCode: number | null): string {
  if (statusCode === 5) return "bg-emerald-100 text-emerald-950";
  if (statusCode === 6) return "bg-slate-200 text-slate-800";
  if (statusCode === 7 || statusCode === 18) return "bg-red-100 text-red-900";
  return "bg-amber-100 text-amber-950";
}

function TenderRow({ tender }: { tender: Tender }) {
  const location = [tender.commune, tender.region].filter(Boolean).join(", ");
  const rubrics = tender.rubrics.length
    ? tender.rubrics
    : [{ slug: "sin-clasificar", name: "Sin clasificar" }];
  return (
    <article className="grid gap-4 px-4 py-5 sm:px-5 md:grid-cols-[minmax(0,1fr)_180px] md:gap-6">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Badge className={statusClass(tender.statusCode)}>{tender.status}</Badge>
          <span className="font-mono text-xs text-slate-600">{tender.externalCode}</span>
          {tender.enrichmentStatus !== "complete" && (
            <span className="text-xs text-amber-800">Detalle en enriquecimiento</span>
          )}
        </div>
        <h2 className="balance text-lg font-semibold leading-6 tracking-[-0.01em] text-slate-950">
          <Link
            href={`/licitaciones/${encodeURIComponent(tender.externalCode)}`}
            className="rounded hover:text-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
          >
            {tender.title}
          </Link>
        </h2>
        <div className="mt-3 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-2">
          <p className="flex min-w-0 items-start gap-2">
            <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="truncate">{tender.organizationName ?? "Organismo no informado"}</span>
          </p>
          <p className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {location || "Ubicación no informada"}
          </p>
          <p className="flex items-start gap-2 sm:col-span-2">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            Publicada {formatDate(tender.publishedAt)} · Cierra {formatDate(tender.closingAt)}
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Rubros">
          {rubrics.slice(0, 3).map((rubric) => (
            <Badge
              key={rubric.slug}
              className={
                rubric.slug === "sin-clasificar"
                  ? "bg-amber-50 text-amber-900"
                  : "bg-teal-50 text-teal-900"
              }
            >
              {rubric.name}
            </Badge>
          ))}
        </div>
      </div>
      <div className="flex items-end justify-between border-t border-slate-100 pt-3 md:block md:border-l md:border-t-0 md:pl-5 md:pt-0 md:text-right">
        <div>
          <p className="text-xs font-medium text-slate-500">Monto estimado</p>
          <p className="num mt-1 text-base font-semibold text-slate-950">
            {formatMoney(tender.estimatedAmount, tender.currency)}
          </p>
        </div>
        <p className={`mt-3 text-xs font-medium ${tender.statusCode === 5 ? "text-teal-700" : "text-slate-500"}`}>
          {timeRemaining(tender.closingAt)}
        </p>
      </div>
    </article>
  );
}

export function TenderList({ items }: { items: Tender[] }) {
  if (!items.length) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 px-6 py-14 text-center">
        <h2 className="text-lg font-semibold text-slate-950">No encontramos licitaciones</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-600">
          Ajusta los filtros o usa términos más generales. La búsqueda siempre se limita a publicaciones de los últimos 7 días.
        </p>
      </div>
    );
  }
  return (
    <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
      {items.map((item) => (
        <TenderRow key={item.id} tender={item} />
      ))}
    </div>
  );
}
