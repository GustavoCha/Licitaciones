const DATE_FORMATTER = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Santiago",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const DATE_DISPLAY = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const DATE_TIME_DISPLAY = new Intl.DateTimeFormat("es-CL", {
  timeZone: "America/Santiago",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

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
  return { from: shiftDateKey(to, -6), to };
}

export function formatDate(value: string | null): string {
  if (!value) return "No informada";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "No informada" : DATE_DISPLAY.format(date);
}

export function formatDateTime(value: string | null): string {
  if (!value) return "Sin sincronizaciones exitosas";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Fecha no disponible" : `${DATE_TIME_DISPLAY.format(date)} h`;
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

export function formatMoney(amount: number | null, currency: string | null): string {
  if (amount === null || !Number.isFinite(amount)) return "No informado";
  const code = currency?.trim().toUpperCase() || "CLP";
  try {
    return new Intl.NumberFormat("es-CL", {
      style: "currency",
      currency: code,
      maximumFractionDigits: code === "CLP" ? 0 : 2,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("es-CL").format(amount)} ${code}`;
  }
}

export function isClosingSoon(value: string | null, now = new Date()): boolean {
  if (!value) return false;
  const closing = new Date(value).getTime();
  const diff = closing - now.getTime();
  return diff > 0 && diff <= 48 * 3_600_000;
}
