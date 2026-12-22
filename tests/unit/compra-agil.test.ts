import { describe, expect, it } from "vitest";

import { RequestBudget } from "@/lib/chilecompra/client";
import {
  CompraAgilClient,
  compraAgilUrl,
  formatCompraAgilInstant,
  interpretCompraAgilResponse,
  isCompraAgilCode,
  isOpenCompraAgil,
  normalizeCompraAgilDetail,
  normalizeCompraAgilListItem,
  parseCompraAgilDate,
  unspscClass,
} from "@/lib/chilecompra/compra-agil";
import { ApiPayloadError, ChileCompraHttpError, TicketInvalidError } from "@/lib/chilecompra/errors";

import { fixtureText } from "./fixtures";

function listItems(): unknown[] {
  return (JSON.parse(fixtureText("compra-agil-list.json")) as { payload: { items: unknown[] } }).payload.items;
}

function detailPayload(): unknown {
  return (JSON.parse(fixtureText("compra-agil-detail.json")) as { payload: unknown }).payload;
}

describe("Compra Ágil: fechas y códigos", () => {
  it("reads every date as Chile local time, ignoring the misleading Z suffix and milliseconds", () => {
    // 10:30 en Santiago (verano, UTC-3) = 13:30 UTC, con o sin "Z" y milisegundos.
    expect(parseCompraAgilDate("2026-12-23 10:30")).toBe("2026-12-23T13:30:00.000Z");
    expect(parseCompraAgilDate("2026-12-23T10:30:00Z")).toBe("2026-12-23T13:30:00.000Z");
    expect(parseCompraAgilDate("2026-12-22T10:10:01.400Z")).toBe("2026-12-22T13:10:01.000Z");
    // Invierno (UTC-4).
    expect(parseCompraAgilDate("2026-06-15 10:00")).toBe("2026-06-15T14:00:00.000Z");
    expect(parseCompraAgilDate(null)).toBeNull();
    expect(parseCompraAgilDate("")).toBeNull();
  });

  it("formats query instants as Chile local time with a Z suffix", () => {
    expect(formatCompraAgilInstant(new Date("2026-12-22T12:00:00.000Z"))).toBe("2026-12-22T09:00:00Z");
    expect(formatCompraAgilInstant(new Date("2026-06-15T14:00:00.000Z"))).toBe("2026-06-15T10:00:00Z");
  });

  it("recognizes Compra Ágil codes and builds the buscador link", () => {
    expect(isCompraAgilCode("2676-1008-COT26")).toBe(true);
    expect(isCompraAgilCode("1000-1-LE26")).toBe(false);
    expect(compraAgilUrl("2676-1008-COT26")).toBe("https://buscador.mercadopublico.cl/ficha?code=2676-1008-COT26");
  });

  it("maps 8-digit UNSPSC products to their class, like CodigoCategoria in v1", () => {
    expect(unspscClass("56101703")).toBe("56101700");
    expect(unspscClass("5610")).toBeNull();
    expect(unspscClass(null)).toBeNull();
  });
});

describe("Compra Ágil: listado", () => {
  it("normalizes a published item with canonical region, CLP amount and v1 status code", () => {
    const tender = normalizeCompraAgilListItem(listItems()[0])!;
    expect(tender).toMatchObject({
      external_code: "9001-101-COT26",
      title: "3 ESCRITORIOS CON INSTALACION",
      description: null,
      status: "Publicada",
      status_code: 5,
      tender_type: null,
      organization_code: null,
      organization_name: "MUNICIPALIDAD DE PRUEBA",
      region: "Región Metropolitana de Santiago",
      commune: null,
      published_at: "2026-12-22T13:09:00.000Z",
      closing_at: "2026-12-23T13:30:00.000Z",
      estimated_amount: 240000,
      amount_visibility: null,
      currency: "CLP",
      official_url: "https://buscador.mercadopublico.cl/ficha?code=9001-101-COT26",
      enrichment_status: "partial",
      items: [],
      award: null,
    });
    // El primer llamado coincide con el cierre vigente: no se duplica en el calendario.
    expect(tender.key_dates).toEqual({ secondCallClosing: "2026-12-24T13:50:11.000Z" });
    expect(tender.conditions).toEqual({ buyingUnit: "DEPARTAMENTO DE ADQUISICIONES", call: 1, offersReceived: 0 });
    expect(tender.detail_hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("maps region codes to v1 names even when the API pads them with spaces", () => {
    const tender = normalizeCompraAgilListItem(listItems()[1])!;
    expect(tender.region).toBe("Región de Tarapacá");
    // Monto oficial aunque sea mínimo (no se inventa ni se corrige).
    expect(tender.estimated_amount).toBe(5);
    expect(tender.conditions.offersReceived).toBe(2);
  });

  it("keeps the official label for cancelled items, maps them to code 18 and treats 0 as unknown", () => {
    const tender = normalizeCompraAgilListItem(listItems()[2])!;
    expect(tender.status).toBe("Cancelada");
    expect(tender.status_code).toBe(18);
    expect(tender.estimated_amount).toBeNull();
    // Código de región desconocido: se usa el nombre informado, limpio.
    expect(tender.region).toBe("Región Inventada");
    expect(tender.conditions.call).toBe(2);
    expect(tender.key_dates).toEqual({ firstCallClosing: "2026-12-21T19:00:00.000Z" });
    expect(isOpenCompraAgil(tender, new Date("2026-12-20T00:00:00Z"))).toBe(false);
  });

  it("rejects items without a publication date instead of inventing one", () => {
    const item = { ...(listItems()[0] as Record<string, unknown>), fechas: { fecha_cierre: "2026-12-23 10:30" } };
    expect(normalizeCompraAgilListItem(item)).toBeNull();
  });

  it("knows whether an item is still open", () => {
    const tender = normalizeCompraAgilListItem(listItems()[0])!;
    expect(isOpenCompraAgil(tender, new Date("2026-12-23T13:00:00Z"))).toBe(true);
    expect(isOpenCompraAgil(tender, new Date("2026-12-23T14:00:00Z"))).toBe(false);
  });
});

describe("Compra Ágil: detalle", () => {
  it("adds description, UNSPSC items, delivery terms and budget", () => {
    const tender = normalizeCompraAgilDetail(detailPayload())!;
    expect(tender.enrichment_status).toBe("complete");
    expect(tender.description).toBe("3 ESCRITORIOS CON INSTALACION, SE ADJUNTA ARCHIVO CON ESPECIFICACIONES");
    expect(tender.estimated_amount).toBe(240000);
    expect(tender.items).toEqual([
      {
        external_item_code: "1",
        product_code: "56101703",
        category_code: "56101700",
        category_name: null,
        product_name: "Escritorios",
        description: "ESCRITORIO CON INSTALACION",
        quantity: 3,
        unit_of_measure: "EA",
      },
      {
        external_item_code: "2",
        product_code: "5610",
        category_code: null,
        category_name: null,
        product_name: "Sillas",
        description: null,
        quantity: 2,
        unit_of_measure: null,
      },
    ]);
    expect(tender.conditions).toEqual({
      buyingUnit: "DEPARTAMENTO DE ADQUISICIONES",
      deliveryAddress: "AVENIDA DE PRUEBA 123",
      deliveryDays: 2,
      call: 1,
      offersReceived: 1,
    });
    expect(tender.key_dates).toEqual({ secondCallClosing: "2026-12-24T13:50:00.000Z" });
  });

  it("never carries supplier data (RUT, business name or bid amounts)", () => {
    const serialized = JSON.stringify(normalizeCompraAgilDetail(detailPayload()));
    expect(serialized).not.toContain("11.111.111-1");
    expect(serialized).not.toContain("PERSONA DE PRUEBA");
    expect(serialized).not.toContain("230000");
    expect(serialized).not.toContain("60.000.000-0");
  });

  it("omits a description that only repeats the title", () => {
    const raw = { ...(detailPayload() as Record<string, unknown>), descripcion: " 3 ESCRITORIOS CON INSTALACION " };
    expect(normalizeCompraAgilDetail(raw)!.description).toBeNull();
  });

  it("produces a stable hash for identical payloads and a different one when data changes", () => {
    const a = normalizeCompraAgilDetail(detailPayload())!;
    const b = normalizeCompraAgilDetail(detailPayload())!;
    const changed = normalizeCompraAgilDetail({ ...(detailPayload() as Record<string, unknown>), nombre: "Otro" })!;
    expect(a.detail_hash).toBe(b.detail_hash);
    expect(changed.detail_hash).not.toBe(a.detail_hash);
  });
});

describe("Compra Ágil: respuestas de la API", () => {
  it("returns the payload of a successful response", () => {
    const payload = interpretCompraAgilResponse(200, fixtureText("compra-agil-list.json")) as { items: unknown[] };
    expect(payload.items).toHaveLength(3);
  });

  it("treats NOK, invalid JSON and other shapes as contract errors, never as empty lists", () => {
    expect(() => interpretCompraAgilResponse(200, fixtureText("compra-agil-error.json"))).toThrow(ApiPayloadError);
    expect(() => interpretCompraAgilResponse(200, "<html>")).toThrow(ApiPayloadError);
    expect(() => interpretCompraAgilResponse(200, "[]")).toThrow(ApiPayloadError);
  });

  it("stops on an invalid ticket and reports quota exhaustion as HTTP 429", () => {
    expect(() => interpretCompraAgilResponse(403, "{}")).toThrow(TicketInvalidError);
    try {
      interpretCompraAgilResponse(429, "{}", 30_000);
      throw new Error("no lanzó");
    } catch (error) {
      expect(error).toBeInstanceOf(ChileCompraHttpError);
      expect((error as ChileCompraHttpError).status).toBe(429);
      expect((error as ChileCompraHttpError).retryAfterMs).toBe(30_000);
    }
    expect(interpretCompraAgilResponse(404, "{}")).toBeNull();
  });
});

describe("CompraAgilClient", () => {
  const TICKET = "F8537A18-6766-4DEF-9E59-426B4FEE2844";

  function fakeClient(replies: Array<{ status: number; body: string }>, budget = 10) {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const sleeps: number[] = [];
    const fetchImpl = (async (input: URL | RequestInfo, init?: RequestInit) => {
      calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
      const reply = replies.shift() ?? { status: 200, body: fixtureText("compra-agil-list.json") };
      return new Response(reply.body, { status: reply.status, headers: { "content-type": "application/json" } });
    }) as typeof fetch;
    const requestBudget = new RequestBudget(budget);
    const client = new CompraAgilClient({
      ticket: TICKET,
      budget: requestBudget,
      requestIntervalMs: 0,
      timeoutMs: 5000,
      retryAttempts: 1,
      fetchImpl,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    return { client, calls, budget: requestBudget, sleeps };
  }

  it("sends the ticket as a header (never in the URL) and local-time change windows", async () => {
    const { client, calls } = fakeClient([]);
    const page = await client.list({
      changedFrom: new Date("2026-12-22T12:00:00.000Z"),
      changedTo: new Date("2026-12-22T13:30:00.000Z"),
      page: 2,
    });
    expect(page).toMatchObject({ totalPages: 1, totalResults: 3, page: 1 });
    expect(page.items).toHaveLength(3);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe("https://api2.mercadopublico.cl/v2/compra-agil");
    expect(url.searchParams.get("cambio_desde")).toBe("2026-12-22T09:00:00Z");
    expect(url.searchParams.get("cambio_hasta")).toBe("2026-12-22T10:30:00Z");
    expect(url.searchParams.get("tamano_pagina")).toBe("50");
    expect(url.searchParams.get("numero_pagina")).toBe("2");
    expect(calls[0]!.url).not.toContain(TICKET);
    expect(calls[0]!.headers.ticket).toBe(TICKET);
  });

  it("waits at least a minute after HTTP 429, retries once and then gives up", async () => {
    const { client, calls, budget, sleeps } = fakeClient([
      { status: 429, body: "{}" },
      { status: 429, body: "{}" },
    ]);
    await expect(client.detail("9001-101-COT26")).rejects.toBeInstanceOf(ChileCompraHttpError);
    expect(calls).toHaveLength(2);
    expect(budget.used).toBe(2);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(60_000);
  });

  it("recovers when the burst limit clears on the retry", async () => {
    const { client, calls } = fakeClient([
      { status: 429, body: "{}" },
      { status: 200, body: fixtureText("compra-agil-detail.json") },
    ]);
    const payload = (await client.detail("9001-101-COT26")) as { codigo: string };
    expect(payload.codigo).toBe("9001-101-COT26");
    expect(calls).toHaveLength(2);
  });

  it("retries a transient 503 once", async () => {
    const { client, calls } = fakeClient([
      { status: 503, body: "" },
      { status: 200, body: fixtureText("compra-agil-detail.json") },
    ]);
    const payload = (await client.detail("9001-101-COT26")) as { codigo: string };
    expect(payload.codigo).toBe("9001-101-COT26");
    expect(calls).toHaveLength(2);
  });

  it("redacts the ticket from log messages", () => {
    const { client } = fakeClient([]);
    expect(client.safeMessage(new Error(`fallo con ticket ${TICKET}`))).not.toContain(TICKET);
  });
});
