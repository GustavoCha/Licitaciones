/** Días calendario de la ventana pública (regla de AGENTS.md; también impuesta en SQL). */
export const PUBLIC_WINDOW_DAYS = 7;

const TIME_ZONE = "America/Santiago";

const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const DATE_DISPLAY = new Intl.DateTimeFormat("es-CL", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_TIME_DISPLAY = new Intl.DateTimeFormat("es-CL", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const DEADLINE_PARTS = new Intl.DateTimeFormat("es-CL", {
  timeZone: TIME_ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const LONG_DAY = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", day: "numeric", month: "long" });
const LONG_DAY_YEAR = new Intl.DateTimeFormat("es-CL", {
  timeZone: "UTC",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function parse(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function santiagoDateKey(date = new Date()): string {
  return DATE_FORMATTER.format(date);
}

export function shiftDateKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function publicDateWindow(now = new Date()): { from: string; to: string } {
  const to = santiagoDateKey(now);
  return { from: shiftDateKey(to, -(PUBLIC_WINDOW_DAYS - 1)), to };
}

export function formatDate(value: string | null): string {
  const date = parse(value);
  return date ? DATE_DISPLAY.format(date) : "No informada";
}

export function formatDateTime(value: string | null): string {
  if (!value) return "Sin sincronizaciones exitosas";
  const date = parse(value);
  return date ? `${DATE_TIME_DISPLAY.format(date)} h` : "Fecha no disponible";
}

/** "mar 22 dic, 15:00 h" (agrega el año si no es el año en curso). Hora de Chile. */
export function formatDeadline(value: string | null, now = new Date()): string {
  const date = parse(value);
  if (!date) return "No informada";
  const parts = Object.fromEntries(DEADLINE_PARTS.formatToParts(date).map((part) => [part.type, part.value]));
  const sameYear = parts.year === DEADLINE_PARTS.formatToParts(now).find((part) => part.type === "year")?.value;
  const day = `${parts.weekday} ${parts.day} ${parts.month}${sameYear ? "" : ` ${parts.year}`}`;
  return `${day}, ${parts.hour}:${parts.minute} h`;
}

/** "15 al 21 de diciembre de 2026" o "28 de diciembre de 2026 al 3 de enero de 2027". */
export function formatDateRange(fromKey: string, toKey: string): string {
  const from = new Date(`${fromKey}T12:00:00.000Z`);
  const to = new Date(`${toKey}T12:00:00.000Z`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return `${fromKey} al ${toKey}`;
  if (fromKey === toKey) return LONG_DAY_YEAR.format(from);
  const sameYear = from.getUTCFullYear() === to.getUTCFullYear();
  const sameMonth = sameYear && from.getUTCMonth() === to.getUTCMonth();
  if (sameMonth) return `${from.getUTCDate()} al ${LONG_DAY_YEAR.format(to)}`;
  if (sameYear) return `${LONG_DAY.format(from)} al ${LONG_DAY_YEAR.format(to)}`;
  return `${LONG_DAY_YEAR.format(from)} al ${LONG_DAY_YEAR.format(to)}`;
}

export function timeRemaining(value: string | null, now = new Date()): string {
  if (!value) return "Cierre no informado";
  const target = new Date(value).getTime();
  if (Number.isNaN(target)) return "Cierre no informado";
  const diff = target - now.getTime();
  if (diff <= 0) return "Plazo finalizado";
  const hours = Math.floor(diff / 3_600_000);
  const days = Math.floor(hours / 24);
  if (days >= 1) return `${days} ${days === 1 ? "día" : "días"} para cerrar`;
  if (hours >= 1) return `${hours} ${hours === 1 ? "hora" : "horas"} para cerrar`;
  const minutes = Math.max(1, Math.floor(diff / 60_000));
  return `${minutes} min para cerrar`;
}

export type ClosingUrgency = "unknown" | "closed" | "critical" | "warning" | "normal";

/** L-2: rojo bajo 24 h, ámbar bajo 72 h, neutro si ya cerró. */
export function closingUrgency(value: string | null, now = new Date()): ClosingUrgency {
  const date = parse(value);
  if (!date) return "unknown";
  const diff = date.getTime() - now.getTime();
  if (diff <= 0) return "closed";
  if (diff < 24 * 3_600_000) return "critical";
  if (diff < 72 * 3_600_000) return "warning";
  return "normal";
}

/** Texto de plazo que no depende del color: "Cierra hoy a las 15:00 h", "Cierra en 3 días". */
export function closingLabel(value: string | null, now = new Date()): string {
  const date = parse(value);
  if (!date) return "Cierre no informado";
  const diff = date.getTime() - now.getTime();
  if (diff <= 0) return "Plazo finalizado";
  const time = DEADLINE_PARTS.formatToParts(date);
  const hhmm = `${time.find((part) => part.type === "hour")?.value}:${time.find((part) => part.type === "minute")?.value} h`;
  const todayKey = santiagoDateKey(now);
  const dateKey = santiagoDateKey(date);
  if (dateKey === todayKey) return `Cierra hoy a las ${hhmm}`;
  if (dateKey === shiftDateKey(todayKey, 1)) return `Cierra mañana a las ${hhmm}`;
  const days = Math.round(
    (new Date(`${dateKey}T12:00:00Z`).getTime() - new Date(`${todayKey}T12:00:00Z`).getTime()) / 86_400_000,
  );
  return `Cierra en ${days} días`;
}

export type DeadlineParts = { weekday: string; day: string; month: string; time: string; year: string };

/** Partes del cierre en hora de Chile para el bloque de plazo: "mar", "22", "dic", "15:00". */
export function deadlineParts(value: string | null): DeadlineParts | null {
  const date = parse(value);
  if (!date) return null;
  const parts = Object.fromEntries(DEADLINE_PARTS.formatToParts(date).map((part) => [part.type, part.value]));
  const clean = (text: string | undefined) => (text ?? "").replace(/\.$/, "");
  return {
    weekday: clean(parts.weekday),
    day: parts.day ?? "",
    month: clean(parts.month),
    time: `${parts.hour}:${parts.minute}`,
    year: parts.year ?? "",
  };
}

/** Cuenta regresiva breve que no depende del color: "Quedan 5 h", "Mañana", "En 4 días", "Cerrada". */
export function closingCountdown(value: string | null, now = new Date()): string {
  const date = parse(value);
  if (!date) return "Sin fecha de cierre";
  const diff = date.getTime() - now.getTime();
  if (diff <= 0) return "Cerrada";
  if (diff < 3_600_000) return `Quedan ${Math.max(1, Math.floor(diff / 60_000))} min`;
  if (diff < 24 * 3_600_000) return `Quedan ${Math.floor(diff / 3_600_000)} h`;
  const todayKey = santiagoDateKey(now);
  const dateKey = santiagoDateKey(date);
  if (dateKey === shiftDateKey(todayKey, 1)) return "Mañana";
  const days = Math.round(
    (new Date(`${dateKey}T12:00:00Z`).getTime() - new Date(`${todayKey}T12:00:00Z`).getTime()) / 86_400_000,
  );
  return `En ${days} días`;
}

const WEEKDAY_SHORT = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "short" });
const WEEKDAY_LONG = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" });
const MONTH_SHORT = new Intl.DateTimeFormat("es-CL", { timeZone: "UTC", month: "short" });

/** Día calendario (AAAA-MM-DD) descrito para la agenda: "lun", "22", "dic", "lunes, 22 de diciembre". */
export function describeDateKey(dateKey: string): { weekday: string; day: number; month: string; long: string; weekend: boolean } {
  const date = new Date(`${dateKey}T12:00:00.000Z`);
  const weekdayIndex = date.getUTCDay();
  return {
    weekday: WEEKDAY_SHORT.format(date).replace(/\.$/, ""),
    day: date.getUTCDate(),
    month: MONTH_SHORT.format(date).replace(/\.$/, ""),
    long: WEEKDAY_LONG.format(date),
    weekend: weekdayIndex === 0 || weekdayIndex === 6,
  };
}

const CURRENCY_LABEL: Record<string, string> = { CLF: "UF", UTM: "UTM" };

/**
 * Formato de montos (F-5, L-7). CLF se muestra como UF; nunca se inventa una equivalencia en
 * pesos sin una fuente de conversión autorizada. Desconocido nunca se muestra como cero.
 */
export function formatMoney(
  amount: number | null,
  currency: string | null,
  visibility: 0 | 1 | null = null,
): string {
  if (amount === null || !Number.isFinite(amount)) {
    return visibility === 0 ? "No publicado por el organismo" : "No informado";
  }
  const code = currency?.trim().toUpperCase() || "CLP";
  const decimal = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
  if (CURRENCY_LABEL[code]) return `${CURRENCY_LABEL[code]} ${decimal.format(amount)}`;
  try {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: code,
      minimumFractionDigits: 0,
      maximumFractionDigits: code === "CLP" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${decimal.format(amount)} ${code}`;
  }
}

export function currencyLabel(currency: string | null): string {
  if (!currency) return "No informada";
  const code = currency.toUpperCase();
  return (
    { CLP: "Pesos chilenos (CLP)", CLF: "Unidad de Fomento (UF)", UTM: "Unidad Tributaria Mensual (UTM)", USD: "Dólares (USD)", EUR: "Euros (EUR)" }[
      code
    ] ?? code
  );
}

export function isClosingSoon(value: string | null, now = new Date()): boolean {
  if (!value) return false;
  const closing = new Date(value).getTime();
  const diff = closing - now.getTime();
  return diff > 0 && diff <= 48 * 3_600_000;
}

/** Hace cuánto ocurrió algo, en texto corto: "hace 25 min", "hace 3 h", "hace 2 días". */
export function formatAge(value: string | null, now = new Date()): string | null {
  const date = parse(value);
  if (!date) return null;
  const minutes = Math.max(0, Math.round((now.getTime() - date.getTime()) / 60_000));
  if (minutes < 1) return "hace un momento";
  if (minutes < 60) return `hace ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `hace ${hours} h`;
  return `hace ${Math.round(hours / 24)} días`;
}
