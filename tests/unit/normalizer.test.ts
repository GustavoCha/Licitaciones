import { describe, expect, it } from "vitest";

import {
  normalizeAmount,
  normalizeAward,
  normalizeConditions,
  normalizeDetail,
  parseChileCompraDate,
  sanitizeRawDetail,
  sanitizeText,
} from "@/lib/chilecompra/normalizer";
import type { RawTenderDetail } from "@/lib/chilecompra/schemas";

import { fixtureDetail } from "./fixtures";

describe("ChileCompra normalizer", () => {
  it("interprets naive API dates in America/Santiago", () => {
    expect(parseChileCompraDate("2026-12-18T10:00:00")).toBe("2026-12-18T13:00:00.000Z");
  });

  it("removes markup and executable content", () => {
    expect(sanitizeText("<b>Compra</b><script>alert(1)</script> pública")).toBe("Compra pública");
  });

  it("normalizes a real-shaped tender detail and its UNSPSC item", () => {
    const result = normalizeDetail({
      CodigoExterno: "1234-5-LE26",
      Nombre: "Servicio de software",
      Descripcion: "Desarrollo y soporte",
      CodigoEstado: 5,
      Estado: "Publicada",
      Tipo: "LE",
      Moneda: "CLP",
      VisibilidadMonto: 1,
      MontoEstimado: 25000000,
      Comprador: {
        CodigoOrganismo: "100",
        NombreOrganismo: "Municipalidad de prueba",
        RegionUnidad: "Región Metropolitana de Santiago",
        ComunaUnidad: "Santiago",
      },
      Fechas: {
        FechaPublicacion: "2026-12-18T10:00:00",
        FechaCierre: "2026-12-22T15:00:00",
      },
      Items: {
        Cantidad: 1,
        Listado: [
          {
            Correlativo: 1,
            CodigoProducto: 81111504,
            CodigoCategoria: "81111500",
            Categoria: "Ingeniería de software",
            NombreProducto: "Programación de aplicaciones",
            Cantidad: 12,
            UnidadMedida: "Mes",
          },
        ],
      },
    });
    expect(result?.published_at).toBe("2026-12-18T13:00:00.000Z");
    expect(result?.items[0]?.category_code).toBe("81111500");
    expect(result?.estimated_amount).toBe(25000000);
    expect(result?.official_url).toBe(
      "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=1234-5-LE26",
    );
  });

  it("rejects details without a real publication date", () => {
    expect(normalizeDetail({ CodigoExterno: "1234-5-LE26", Nombre: "Sin fecha" })).toBeNull();
  });

  it("deduplicates items that repeat the same ChileCompra correlativo", () => {
    const result = normalizeDetail({
      CodigoExterno: "1234-6-LE26",
      Nombre: "Detalle con duplicados",
      Fechas: { FechaPublicacion: "2026-12-18T10:00:00" },
      Items: {
        Listado: [
          { Correlativo: 1, CodigoProducto: 81111504, NombreProducto: "Primer registro" },
          { Correlativo: 1, CodigoProducto: 81111504, NombreProducto: "Registro repetido" },
          { Correlativo: 2, CodigoProducto: 81111800, NombreProducto: "Segundo registro" },
        ],
      },
    });

    expect(result?.items).toHaveLength(2);
    expect(result?.items.map((item) => item.external_item_code)).toEqual(["1", "2"]);
    expect(result?.items[0]?.product_name).toBe("Primer registro");
  });
});

describe("amounts (D-3, L-7)", () => {
  it("stores MontoEstimado = 0 as unknown (null), never as zero", () => {
    const result = normalizeDetail(fixtureDetail("detail-zero-amount.json"));
    expect(result?.estimated_amount).toBeNull();
    expect(result?.amount_visibility).toBe(1);
    expect(result?.currency).toBe("CLF");
  });

  it("distinguishes an amount hidden by the buyer from an unknown amount", () => {
    const hidden = normalizeDetail(fixtureDetail("detail-hidden-amount.json"));
    expect(hidden?.estimated_amount).toBeNull();
    expect(hidden?.amount_visibility).toBe(0);
    expect(normalizeAmount(undefined, undefined)).toEqual({ estimated_amount: null, amount_visibility: null });
  });

  it("parses decimal amounts written with a comma and rejects negatives", () => {
    expect(normalizeDetail(fixtureDetail("detail-no-items.json"))?.estimated_amount).toBe(450.5);
    expect(normalizeAmount(1, -10).estimated_amount).toBeNull();
    expect(normalizeAmount("1", "24000000").estimated_amount).toBe(24_000_000);
  });

  it("keeps FechaPublicacion as the publication date and ignores FechaCreacion", () => {
    const result = normalizeDetail(fixtureDetail("detail-complete.json"));
    expect(result?.published_at).toBe("2026-12-21T12:30:00.000Z");
  });

  it("produces the same hash for the same response (idempotent ingestion)", () => {
    const first = normalizeDetail(fixtureDetail("detail-complete.json"));
    const second = normalizeDetail(fixtureDetail("detail-complete.json"));
    expect(first?.detail_hash).toBe(second?.detail_hash);
  });
});

describe("detail fields used by change detection and the detail page (B-4, L-1)", () => {
  it("maps documented key dates in America/Santiago and leaves missing ones out", () => {
    const result = normalizeDetail(fixtureDetail("detail-complete.json"));
    expect(result?.key_dates).toEqual({
      questionsStart: "2026-12-21T12:00:00.000Z",
      questionsEnd: "2026-12-23T21:00:00.000Z",
      answersPublished: "2026-12-24T21:00:00.000Z",
      siteVisit: "2026-12-22T13:00:00.000Z",
      technicalOpening: "2026-12-30T18:01:00.000Z",
      economicOpening: "2026-12-30T18:01:00.000Z",
      estimatedAward: "2027-01-15T21:00:00.000Z",
      estimatedSigning: "2027-01-22T21:00:00.000Z",
    });
    // FechaAdjudicacion y FechaEntregaAntecedentes vienen nulos: desconocido no es una fecha.
    expect(result?.key_dates).not.toHaveProperty("awardedAt");
    expect(result?.key_dates).not.toHaveProperty("documentsDelivery");
  });

  it("keeps only documented condition codes and the buying unit", () => {
    const result = normalizeDetail(fixtureDetail("detail-complete.json"));
    expect(result?.conditions).toMatchObject({
      estimationType: 1,
      paymentModality: 1,
      contractDuration: 12,
      contractDurationUnit: 4,
      renewable: false,
      subcontracting: false,
      stages: 1,
      deadlineExtension: true,
      complaints: 2,
      siteVisitAddress: "Av. Ejemplo 123, Valparaíso",
    });
    expect(typeof result?.conditions.buyingUnit).toBe("string");
  });

  it("drops out-of-range codes instead of inventing a value", () => {
    const conditions = normalizeConditions({
      Estimacion: 9,
      Modalidad: "x",
      TiempoDuracionContrato: 0,
      UnidadTiempoDuracionContrato: 8,
      EsRenovable: 3,
    } as unknown as RawTenderDetail);
    expect(conditions).toEqual({});
  });

  it("keeps award data without suppliers and only official act links", () => {
    expect(normalizeAward(null)).toBeNull();
    expect(
      normalizeAward({
        Tipo: 1,
        Fecha: "2027-01-10T12:00:00",
        Numero: "123",
        NumeroOferentes: 4,
        UrlActa: "https://www.mercadopublico.cl/Procurement/Modules/RFB/StepsProcessAward/PreviewAwardAct.aspx?qs=abc",
      }),
    ).toEqual({
      date: "2027-01-10T15:00:00.000Z",
      number: "123",
      bidders: 4,
      actUrl: "https://www.mercadopublico.cl/Procurement/Modules/RFB/StepsProcessAward/PreviewAwardAct.aspx?qs=abc",
    });
    expect(normalizeAward({ UrlActa: "https://evil.example/mercadopublico.cl/acta" })).toBeNull();
  });

  it("changes the hash when a key date changes, so the detail is re-ingested", () => {
    const base = fixtureDetail("detail-complete.json") as { Fechas: Record<string, unknown> };
    const moved = structuredClone(base);
    moved.Fechas.FechaFinal = "2026-12-26T18:00:00";
    expect(normalizeDetail(moved)?.detail_hash).not.toBe(normalizeDetail(base)?.detail_hash);
  });
});

describe("sanitized raw copy (B-6)", () => {
  const PERSONAL = [
    "RutUsuario",
    "CodigoUsuario",
    "NombreUsuario",
    "CargoUsuario",
    "EmailResponsablePago",
    "NombreResponsablePago",
    "EmailResponsableContrato",
    "NombreResponsableContrato",
    "FonoResponsableContrato",
    "RutProveedor",
    "NombreProveedor",
  ];

  function keys(value: unknown, found = new Set<string>()): Set<string> {
    if (Array.isArray(value)) value.forEach((item) => keys(item, found));
    else if (value && typeof value === "object") {
      for (const [key, item] of Object.entries(value)) {
        found.add(key);
        keys(item, found);
      }
    }
    return found;
  }

  it("removes every personal field at any depth and keeps the rest of the response", () => {
    const raw = fixtureDetail("detail-complete.json");
    const withSupplier = structuredClone(raw) as { Items: { Listado: Array<Record<string, unknown>> } };
    withSupplier.Items.Listado[0]!.Adjudicacion = { RutProveedor: "1-9", NombreProveedor: "Persona", Cantidad: 1 };

    const clean = sanitizeRawDetail(withSupplier);
    const found = keys(clean);
    for (const key of PERSONAL) expect(found.has(key)).toBe(false);
    expect(JSON.stringify(clean)).not.toMatch(/@/);
    expect(found.has("CodigoExterno")).toBe(true);
    expect(found.has("CodigoOrganismo")).toBe(true);
    expect(found.has("CodigoProducto")).toBe(true);
    // La copia no altera el objeto original.
    expect(keys(withSupplier).has("RutUsuario")).toBe(true);
  });
});
