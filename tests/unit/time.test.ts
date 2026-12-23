import { describe, expect, it } from "vitest";

import {
  closingCountdown,
  closingLabel,
  closingUrgency,
  deadlineParts,
  describeDateKey,
  formatAge,
  formatDateRange,
  formatDeadline,
  formatMoney,
  publicDateWindow,
  shiftDateKey,
  timeRemaining,
} from "@/lib/time";

describe("time helpers", () => {
  it("builds an inclusive seven-day calendar window", () => {
    expect(publicDateWindow(new Date("2026-12-18T15:00:00Z"))).toEqual({
      from: "2026-12-12",
      to: "2026-12-18",
    });
  });

  it("shifts ISO date keys without depending on the host timezone", () => {
    expect(shiftDateKey("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("never formats an unknown amount as zero", () => {
    expect(formatMoney(null, "CLP")).toBe("No informado");
    expect(formatMoney(0, "CLP")).toContain("0");
  });

  it("reports an expired deadline", () => {
    expect(timeRemaining("2026-01-01T00:00:00Z", new Date("2026-01-02T00:00:00Z"))).toBe("Plazo finalizado");
  });
});

describe("deadlines and money (F-4, F-5, F-10, L-2, L-7)", () => {
  // 21 dic 2026, 12:00 en Chile (UTC-3 en horario de verano).
  const now = new Date("2026-12-21T15:00:00Z");

  it("formats the closing date with time in Chile", () => {
    expect(formatDeadline("2026-12-22T18:00:00Z", now)).toBe("mar 22 dic, 15:00 h");
    expect(formatDeadline("2027-01-05T13:30:00Z", now)).toBe("mar 5 ene 2027, 10:30 h");
    expect(formatDeadline(null, now)).toBe("No informada");
  });

  it("classifies urgency with neutral closed tenders", () => {
    expect(closingUrgency("2026-12-21T20:00:00Z", now)).toBe("critical");
    expect(closingUrgency("2026-12-23T12:00:00Z", now)).toBe("warning");
    expect(closingUrgency("2026-12-30T12:00:00Z", now)).toBe("normal");
    expect(closingUrgency("2026-12-20T12:00:00Z", now)).toBe("closed");
    expect(closingUrgency(null, now)).toBe("unknown");
  });

  it("describes the deadline in words, not only with color", () => {
    expect(closingLabel("2026-12-21T20:00:00Z", now)).toBe("Cierra hoy a las 17:00 h");
    expect(closingLabel("2026-12-22T18:00:00Z", now)).toBe("Cierra mañana a las 15:00 h");
    expect(closingLabel("2026-12-26T18:00:00Z", now)).toBe("Cierra en 5 días");
    expect(closingLabel("2026-12-20T18:00:00Z", now)).toBe("Plazo finalizado");
  });

  it("uses natural Spanish date ranges", () => {
    expect(formatDateRange("2026-12-15", "2026-12-21")).toBe("15 al 21 de diciembre de 2026");
    expect(formatDateRange("2026-11-28", "2026-12-04")).toBe("28 de noviembre al 4 de diciembre de 2026");
    expect(formatDateRange("2026-12-28", "2027-01-03")).toBe("28 de diciembre de 2026 al 3 de enero de 2027");
  });

  it("shows CLF as UF and UTM without inventing a peso equivalent", () => {
    expect(formatMoney(2450.5, "CLF")).toBe("UF 2.450,5");
    expect(formatMoney(820, "UTM")).toBe("UTM 820");
    expect(formatMoney(62001, "CLP")).toBe("$62.001");
  });

  it("distinguishes a hidden amount from an unreported one", () => {
    expect(formatMoney(null, "CLP", 0)).toBe("No publicado por el organismo");
    expect(formatMoney(null, "CLP", 1)).toBe("No informado");
    expect(formatMoney(null, null)).toBe("No informado");
  });

  it("reports data age briefly", () => {
    expect(formatAge("2026-12-21T14:59:50Z", now)).toBe("hace un momento");
    expect(formatAge("2026-12-21T14:35:00Z", now)).toBe("hace 25 min");
    expect(formatAge("2026-12-21T12:00:00Z", now)).toBe("hace 3 h");
    expect(formatAge(null, now)).toBeNull();
  });
});

describe("deadline block helpers", () => {
  const now = new Date("2026-12-21T15:00:00Z"); // 12:00 h en Chile (verano, UTC-3)

  it("splits the closing into Chilean weekday, day, month and time", () => {
    expect(deadlineParts("2026-12-22T18:00:00Z")).toEqual({ weekday: "mar", day: "22", month: "dic", time: "15:00", year: "2026" });
    expect(deadlineParts("2026-09-01T15:00:00Z")?.month).toBe("sept");
    expect(deadlineParts(null)).toBeNull();
  });

  it("counts down in words, never relying on color", () => {
    expect(closingCountdown("2026-12-21T15:40:00Z", now)).toBe("Quedan 40 min");
    expect(closingCountdown("2026-12-21T20:00:00Z", now)).toBe("Quedan 5 h");
    expect(closingCountdown("2026-12-22T22:00:00Z", now)).toBe("Mañana");
    expect(closingCountdown("2026-12-25T15:00:00Z", now)).toBe("En 4 días");
    expect(closingCountdown("2026-12-21T14:00:00Z", now)).toBe("Cerrada");
    expect(closingCountdown(null, now)).toBe("Sin fecha de cierre");
  });

  it("describes agenda days and marks weekends", () => {
    expect(describeDateKey("2026-12-26")).toMatchObject({ weekday: "sáb", day: 26, month: "dic", weekend: true });
    expect(describeDateKey("2026-12-28")).toMatchObject({ long: "lunes, 28 de diciembre", weekend: false });
  });
});
