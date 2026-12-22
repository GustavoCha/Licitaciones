import { Badge } from "@/components/ui/badge";
import { eventLabel } from "@/lib/glossary";
import { formatDateTime } from "@/lib/time";
import type { RecentEvent } from "@/lib/types";

const TONE: Record<string, string> = {
  revoked: "bg-due-tint text-due",
  awarded: "bg-paper text-ink-2 ring-1 ring-inset ring-rule",
  closing_extended: "bg-soon-tint text-soon",
  closing_changed: "bg-soon-tint text-soon",
};
const DEFAULT_TONE = "bg-paper text-ink ring-1 ring-inset ring-rule";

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
