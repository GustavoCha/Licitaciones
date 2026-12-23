import type { AccountNotification } from "@/lib/account";
import { deadlineParts } from "@/lib/time";

/**
 * Texto de cada aviso. El color comunica estado: `due` para lo que obliga a actuar pronto,
 * `soon` para plazos que cambiaron, `done` para un resultado final y `neutral` para el resto.
 */
export type NotificationTone = "due" | "soon" | "done" | "neutral";
export type NotificationText = { headline: string; detail: string | null; tone: NotificationTone };

function when(value: string | null): string | null {
  const parts = deadlineParts(value);
  return parts ? `${parts.weekday} ${parts.day} ${parts.month}, ${parts.time} h` : null;
}

function amount(value: string | null): string | null {
  if (value === null || value.trim() === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 }).format(number) : null;
}

function beforeAfter(before: string | null, after: string | null): string | null {
  if (before && after) return `Antes: ${before}. Ahora: ${after}.`;
  if (after) return `Ahora: ${after}.`;
  return null;
}

const STATUS_TEXT: Array<[RegExp, string, NotificationTone]> = [
  [/^adjudicada/i, "Se adjudicó", "done"],
  [/^proveedor seleccionado/i, "Se seleccionó proveedor", "done"],
  [/^oc emitida/i, "Se emitió la orden de compra", "done"],
  [/^desierta/i, "Quedó desierta", "done"],
  [/^revocada/i, "Fue revocada", "done"],
  [/^cancelada/i, "Fue cancelada", "done"],
  [/^suspendida/i, "Fue suspendida", "soon"],
  [/^publicada/i, "Volvió a recibir ofertas", "soon"],
];

export function describeNotification(item: Pick<AccountNotification, "kind" | "oldValue" | "newValue" | "mechanism">): NotificationText {
  switch (item.kind) {
    case "closing_extended":
      return { headline: "Se amplió el plazo de cierre", detail: beforeAfter(when(item.oldValue), when(item.newValue)), tone: "soon" };
    case "closing_changed":
      return { headline: "Cambió la fecha de cierre", detail: beforeAfter(when(item.oldValue), when(item.newValue)), tone: "soon" };
    case "amount_changed":
      return { headline: "Cambió el monto estimado", detail: beforeAfter(amount(item.oldValue), amount(item.newValue)), tone: "neutral" };
    case "closing_soon": {
      const hours = item.oldValue === "3" ? 3 : item.oldValue === "24" ? 24 : 48;
      const date = when(item.newValue);
      return {
        headline: `Cierra en menos de ${hours} horas`,
        detail: date ? `Cierre: ${date}.` : null,
        tone: hours <= 24 ? "due" : "soon",
      };
    }
    case "status_changed": {
      const status = item.newValue ?? "";
      const match = STATUS_TEXT.find(([pattern]) => pattern.test(status));
      if (match) {
        const previous = item.oldValue ? `Estado anterior: ${item.oldValue}.` : null;
        return { headline: match[1], detail: previous, tone: match[2] };
      }
      return {
        headline: status ? `Cambió de estado: ${status}` : "Cambió de estado",
        detail: item.oldValue ? `Estado anterior: ${item.oldValue}.` : null,
        tone: "neutral",
      };
    }
  }
}

export function mechanismLabel(mechanism: AccountNotification["mechanism"]): string {
  return mechanism === "compra_agil" ? "Compra ágil" : "Licitación";
}
