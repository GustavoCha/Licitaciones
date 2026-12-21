import { Badge } from "@/components/ui/badge";
import { eventLabel } from "@/lib/glossary";
import { formatDateTime } from "@/lib/time";
import type { RecentEvent } from "@/lib/types";

const TONE: Record<string, string> = {
  revoked: "bg-red-50 text-red-900 ring-1 ring-inset ring-red-200",
  awarded: "bg-slate-100 text-slate-800 ring-1 ring-inset ring-slate-300",
};
const DEFAULT_TONE = "bg-sky-50 text-sky-900 ring-1 ring-inset ring-sky-200";

/** Cambios de los últimos 7 días (B-5): plazo extendido, cambio de estado, adjudicación, etc. */
export function EventBadges({ events }: { events: RecentEvent[] | undefined }) {
  if (!events?.length) return null;
  return (
    <>
      {events.slice(0, 3).map((event) => (
        <Badge key={event.kind} className={TONE[event.kind] ?? DEFAULT_TONE} title={`Detectado el ${formatDateTime(event.detectedAt)}`}>
          {eventLabel(event.kind)}
        </Badge>
      ))}
    </>
  );
}
