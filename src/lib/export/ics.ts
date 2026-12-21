import type { Tender } from "@/lib/types";

/** Aviso obligatorio en cada evento: el calendario es una copia, la fuente es Mercado Público. */
export const ICS_DISCLAIMER =
  "Los plazos pueden cambiar. Confirma siempre las fechas en la ficha oficial de Mercado Público antes de ofertar.";

/** Escapa TEXT según RFC 5545 §3.3.11. */
export function icsText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Pliega líneas a 75 octetos (RFC 5545 §3.1) sin cortar caracteres UTF-8. */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let current = "";
  let size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    const limit = parts.length === 0 ? 75 : 74; // las continuaciones empiezan con un espacio
    if (size + bytes > limit) {
      parts.push(current);
      current = "";
      size = 0;
    }
    current += char;
    size += bytes;
  }
  parts.push(current);
  return parts.join("\r\n ");
}

function icsDate(value: Date): string {
  return value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

type CalendarEvent = { key: string; summary: string; at: string; alarms: string[] };

function eventsFor(tender: Tender): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  const dates = tender.keyDates ?? {};
  if (dates.questionsEnd) events.push({ key: "preguntas", summary: "Fin de preguntas", at: dates.questionsEnd, alarms: ["-P1D"] });
  if (dates.siteVisit) events.push({ key: "visita", summary: "Visita a terreno", at: dates.siteVisit, alarms: ["-P1D"] });
  if (tender.closingAt) events.push({ key: "cierre", summary: "Cierre de ofertas", at: tender.closingAt, alarms: ["-P2D", "-PT3H"] });
  return events.filter((event) => !Number.isNaN(new Date(event.at).getTime()));
}

/**
 * Calendario de una licitación (L-1, G-5): cierre y, si se informan, fin de preguntas y visita a
 * terreno. Instantes en UTC para que cada cliente los muestre en su zona horaria.
 */
export function tenderCalendar(tender: Tender, detailUrl: string, now = new Date()): string | null {
  const events = eventsFor(tender);
  if (!events.length) return null;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//LicitaFoco//Licitaciones publicas//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const event of events) {
    const start = new Date(event.at);
    const description = [
      tender.title,
      tender.organizationName ? `Organismo: ${tender.organizationName}` : null,
      `Ficha en LicitaFoco: ${detailUrl}`,
      tender.officialUrl ? `Ficha oficial: ${tender.officialUrl}` : null,
      ICS_DISCLAIMER,
    ]
      .filter(Boolean)
      .join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:${tender.externalCode.toLowerCase()}-${event.key}@licitafoco`,
      `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(start)}`,
      `DTEND:${icsDate(new Date(start.getTime() + 30 * 60_000))}`,
      `SUMMARY:${icsText(`${event.summary} · ${tender.externalCode}`)}`,
      `DESCRIPTION:${icsText(description)}`,
      `URL:${detailUrl}`,
      "TRANSP:TRANSPARENT",
    );
    for (const trigger of event.alarms) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsText(event.summary)}`, `TRIGGER:${trigger}`, "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
