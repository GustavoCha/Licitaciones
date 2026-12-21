import { describe, expect, it } from "vitest";

import {
  ApiPayloadError,
  ChileCompraRecordError,
  ConcurrentRequestError,
  interpretErrorResponse,
  interpretListResponse,
  redactSecrets,
  shouldStopRun,
  TicketInvalidError,
  ChileCompraHttpError,
} from "@/lib/chilecompra/errors";

import { fixtureText } from "./fixtures";

describe("interpretListResponse (D-1)", () => {
  it("treats HTTP 203 with an error body as an invalid ticket, never as an empty list", () => {
    expect(() => interpretListResponse(203, fixtureText("ticket-invalid.json"))).toThrow(TicketInvalidError);
  });

  it("treats Codigo 203 inside an HTTP 200 body as an invalid ticket", () => {
    expect(() => interpretListResponse(200, fixtureText("ticket-invalid.json"))).toThrow(TicketInvalidError);
  });

  it("treats any HTTP 203 as an invalid ticket even if the body is not JSON", () => {
    expect(() => interpretListResponse(203, "<html>Ticket</html>")).toThrow(TicketInvalidError);
  });

  it("detects error 10500 (simultaneous requests) inside a 2xx body", () => {
    expect(() => interpretListResponse(200, fixtureText("concurrent-10500.json"))).toThrow(ConcurrentRequestError);
  });

  it("rejects invalid JSON as a retryable payload error", () => {
    try {
      interpretListResponse(200, '{"Cantidad":1,"Listado":[');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiPayloadError);
      expect((error as ApiPayloadError).kind).toBe("invalid_json");
      expect((error as ApiPayloadError).retryable).toBe(true);
    }
  });

  it("rejects bodies without a Listado array (contract)", () => {
    for (const body of ['{"Cantidad":0}', '{"Listado":{}}', "[]", "null"]) {
      expect(() => interpretListResponse(200, body), body).toThrow(ApiPayloadError);
    }
  });

  it("rejects unknown API error codes without a Listado", () => {
    try {
      interpretListResponse(200, '{"Codigo":10200,"Mensaje":"Error interno"}');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiPayloadError);
      expect((error as ApiPayloadError).kind).toBe("api_error");
      expect((error as ApiPayloadError).apiCode).toBe(10200);
    }
  });

  it("rejects a Cantidad that does not match the Listado length", () => {
    try {
      interpretListResponse(200, fixtureText("listing-count-mismatch.json"));
      expect.unreachable();
    } catch (error) {
      expect((error as ApiPayloadError).kind).toBe("count_mismatch");
    }
  });

  it("accepts a legitimately empty listing", () => {
    expect(interpretListResponse(200, fixtureText("listing-empty.json"))).toEqual([]);
  });

  it("returns the Listado of a valid response", () => {
    expect(interpretListResponse(200, fixtureText("listing-date.json"))).toHaveLength(2);
  });
});

describe("error policy", () => {
  it("stops the run for ticket, concurrency and rate-limit errors only", () => {
    expect(shouldStopRun(new TicketInvalidError())).toBe(true);
    expect(shouldStopRun(new ConcurrentRequestError())).toBe(true);
    expect(shouldStopRun(new ChileCompraHttpError(429, true))).toBe(true);
    expect(shouldStopRun(new ChileCompraHttpError(500, true))).toBe(false);
    expect(shouldStopRun(new ApiPayloadError("contract", "x"))).toBe(false);
  });

  it("marks only process-wide failures as systemic", () => {
    expect(new TicketInvalidError().systemic).toBe(true);
    expect(new ChileCompraHttpError(429, true).systemic).toBe(true);
    expect(new ChileCompraHttpError(502, true).systemic).toBe(false);
    expect(new ApiPayloadError("invalid_json", "x").systemic).toBe(false);
  });
});

describe("redactSecrets", () => {
  it("removes tickets from query strings, headers, JSON and UUID-shaped values", () => {
    const ticket = "F8537A18-6766-4DEF-9E59-426B4FEE2844";
    const text = `GET /licitaciones.json?codigo=1&ticket=${ticket} {"ticket":"${ticket}"} ticket: abc123secret`;
    const clean = redactSecrets(text, [ticket]);
    expect(clean).not.toContain(ticket);
    expect(clean).not.toContain("abc123secret");
    expect(clean).toContain("[REDACTED]");
  });

  it("removes any explicitly provided secret", () => {
    expect(redactSecrets("clave sb_secret_abcdef123 usada", ["sb_secret_abcdef123"])).toBe("clave [REDACTED] usada");
  });
});

describe("interpretErrorResponse (non-2xx bodies)", () => {
  it("classifies the observed HTTP 500 Codigo 10000 as a per-record, non-retryable error", () => {
    const error = interpretErrorResponse(500, fixtureText("record-error-10000.json"));
    expect(error).toBeInstanceOf(ChileCompraRecordError);
    expect(error.retryable).toBe(false);
    expect(error.systemic).toBe(false);
    expect(shouldStopRun(error)).toBe(false);
    // El mensaje no incluye el texto del servidor.
    expect(error.message).not.toMatch(/truncated/i);
  });

  it("detects ticket and concurrency codes regardless of the HTTP status", () => {
    expect(interpretErrorResponse(500, '{"Codigo":203,"Mensaje":"Ticket no válido."}')).toBeInstanceOf(TicketInvalidError);
    expect(interpretErrorResponse(429, fixtureText("concurrent-10500.json"))).toBeInstanceOf(ConcurrentRequestError);
  });

  it("falls back to the HTTP status for empty or non-JSON bodies", () => {
    const error = interpretErrorResponse(503, "<html>Service Unavailable</html>", 2000);
    expect(error).toBeInstanceOf(ChileCompraHttpError);
    expect(error.retryable).toBe(true);
    expect((error as ChileCompraHttpError).retryAfterMs).toBe(2000);
    expect(interpretErrorResponse(404, "")).toMatchObject({ retryable: false, kind: "http" });
  });
});
