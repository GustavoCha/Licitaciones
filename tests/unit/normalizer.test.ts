import { describe, expect, it } from "vitest";

import {
  normalizeDetail,
  parseChileCompraDate,
  sanitizeText,
} from "@/lib/chilecompra/normalizer";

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
