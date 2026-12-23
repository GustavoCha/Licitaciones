import { describe, expect, it } from "vitest";

import { applyAccountOps, followChangeSchema, followUpdateSchema, importSchema, magicLinkSchema, markReadSchema } from "@/lib/account";
import { isAccountLimitError } from "@/lib/auth/account-state";
import { isSameOrigin, requestOrigin, safeReturnPath } from "@/lib/auth/server";
import { describeNotification } from "@/lib/notifications";
import { withFollowedFirst } from "@/lib/sync/policy";

const request = (headers: Record<string, string>) => new Request("https://licitafoco.example/api/cuenta", { method: "POST", headers });

describe("avisos: texto de cada tipo", () => {
  it("plazo ampliado con antes y después en hora de Chile", () => {
    const text = describeNotification({
      kind: "closing_extended",
      oldValue: "2026-12-22T18:00:00Z",
      newValue: "2026-12-26T18:00:00Z",
      mechanism: "licitacion",
    });
    expect(text).toEqual({
      headline: "Se amplió el plazo de cierre",
      detail: "Antes: mar 22 dic, 15:00 h. Ahora: sáb 26 dic, 15:00 h.",
      tone: "soon",
    });
  });

  it("estados finales en lenguaje simple, sin repetir el estado nuevo", () => {
    const awarded = describeNotification({ kind: "status_changed", oldValue: "Cerrada", newValue: "Adjudicada", mechanism: "licitacion" });
    expect(awarded).toEqual({ headline: "Se adjudicó", detail: "Estado anterior: Cerrada.", tone: "done" });
    expect(
      describeNotification({ kind: "status_changed", oldValue: null, newValue: "Desierta (o art. 3 ó 9 Ley 19.886)", mechanism: null }).headline,
    ).toBe("Quedó desierta");
    expect(describeNotification({ kind: "status_changed", oldValue: "Cerrada", newValue: "Publicada", mechanism: "compra_agil" }).headline).toBe(
      "Volvió a recibir ofertas",
    );
    expect(describeNotification({ kind: "status_changed", oldValue: "A", newValue: "Otro estado", mechanism: null }).headline).toBe(
      "Cambió de estado: Otro estado",
    );
  });

  it("recordatorio de cierre por tramo; el de 24 h o menos se marca urgente", () => {
    const soon = describeNotification({ kind: "closing_soon", oldValue: "24", newValue: "2026-12-24T18:00:00Z", mechanism: null });
    expect(soon).toEqual({ headline: "Cierra en menos de 24 horas", detail: "Cierre: jue 24 dic, 15:00 h.", tone: "due" });
    expect(describeNotification({ kind: "closing_soon", oldValue: "48", newValue: null, mechanism: null })).toEqual({
      headline: "Cierra en menos de 48 horas",
      detail: null,
      tone: "soon",
    });
  });

  it("monto: sin dato es «sin detalle», nunca cero", () => {
    expect(describeNotification({ kind: "amount_changed", oldValue: null, newValue: "1500000", mechanism: null }).detail).toBe(
      "Ahora: 1.500.000.",
    );
    expect(describeNotification({ kind: "amount_changed", oldValue: null, newValue: null, mechanism: null }).detail).toBeNull();
  });
});

describe("cuentas: validación en el servidor", () => {
  it("códigos en mayúsculas y con el formato de Mercado Público", () => {
    expect(followChangeSchema.parse({ code: " 1057539-228-cot26 ", following: true })).toEqual({
      code: "1057539-228-COT26",
      following: true,
    });
    expect(followChangeSchema.safeParse({ code: "<script>", following: true }).success).toBe(false);
  });

  it("etapa o nota, con los límites del navegador", () => {
    expect(followUpdateSchema.safeParse({ code: "1000-1-LE26" }).success).toBe(false);
    expect(followUpdateSchema.safeParse({ code: "1000-1-LE26", stage: "ganada" }).success).toBe(false);
    expect(followUpdateSchema.safeParse({ code: "1000-1-LE26", note: "x".repeat(281) }).success).toBe(false);
    expect(followUpdateSchema.safeParse({ code: "1000-1-LE26", note: "" }).success).toBe(true);
  });

  it("importación y avisos con máximos", () => {
    expect(importSchema.safeParse({ follows: Array.from({ length: 101 }, () => ({ code: "A-1" })), dismissed: [] }).success).toBe(false);
    expect(markReadSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(markReadSchema.safeParse({ all: true }).success).toBe(true);
  });

  it("correo normalizado y validado", () => {
    expect(magicLinkSchema.parse({ email: "  Nombre@Empresa.CL " })).toEqual({ email: "nombre@empresa.cl" });
    expect(magicLinkSchema.safeParse({ email: "no-es-correo" }).success).toBe(false);
  });

  it("reconoce el máximo por cuenta que informa Postgres", () => {
    expect(isAccountLimitError({ code: "P0001", hint: "account_limit", message: "Se alcanzó el máximo de 100 por cuenta" })).toBe(true);
    expect(isAccountLimitError({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isAccountLimitError(null)).toBe(false);
  });
});

describe("cuentas: seguridad de las rutas", () => {
  it("vuelve sólo a rutas propias después de ingresar", () => {
    expect(safeReturnPath("/avisos")).toBe("/avisos");
    expect(safeReturnPath("https://otro.example")).toBe("/seguidas");
    expect(safeReturnPath("//otro.example")).toBe("/seguidas");
    expect(safeReturnPath("/\\otro.example")).toBe("/seguidas");
    expect(safeReturnPath("/auth/salir")).toBe("/seguidas");
    expect(safeReturnPath(null)).toBe("/seguidas");
  });

  it("la dirección de vuelta usa el host que escribió el navegador", () => {
    const local = new Request("http://localhost:3100/auth/google", { headers: { host: "127.0.0.1:3100" } });
    expect(requestOrigin(local)).toBe("http://127.0.0.1:3100");
    const vercel = new Request("http://localhost/auth/google", {
      headers: { host: "interno", "x-forwarded-host": "licitafoco.example", "x-forwarded-proto": "https" },
    });
    expect(requestOrigin(vercel)).toBe("https://licitafoco.example");
    const forged = new Request("https://licitafoco.example/auth/google", { headers: { host: "malo.example/ruta?x=" } });
    expect(requestOrigin(forged)).toBe("https://licitafoco.example");
  });

  it("acepta cambios sólo desde el mismo sitio", () => {
    expect(isSameOrigin(request({ origin: "https://licitafoco.example", host: "licitafoco.example" }))).toBe(true);
    expect(isSameOrigin(request({ origin: "https://malo.example", host: "licitafoco.example" }))).toBe(false);
    expect(isSameOrigin(request({ origin: "null", host: "licitafoco.example" }))).toBe(false);
    expect(isSameOrigin(request({ host: "licitafoco.example", "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(isSameOrigin(request({ host: "licitafoco.example" }))).toBe(false);
  });
});

describe("sincronización: seguidas primero", () => {
  it("antepone las seguidas sin duplicar", () => {
    expect(withFollowedFirst(["A", "B", "C"], ["C", "D", "D"])).toEqual(["C", "D", "A", "B"]);
    expect(withFollowedFirst(["A"], [])).toEqual(["A"]);
  });
});

describe("cuentas: cambios hechos mientras la cuenta carga", () => {
  const account = {
    follows: [{ code: "A-1", stage: "preparando" as const, note: "nota" }],
    dismissed: ["D-1"],
  };

  it("se aplican sobre la cuenta en orden, sin perder etapa ni nota de lo ya seguido", () => {
    expect(
      applyAccountOps(account, [
        { type: "follow", code: "B-1", following: true },
        { type: "update", code: "B-1", change: { stage: "enviada" } },
        { type: "follow", code: "A-1", following: true },
        { type: "discard", code: "D-2", discarded: true },
        { type: "discard", code: "D-1", discarded: false },
      ]),
    ).toEqual({
      follows: [
        { code: "A-1", stage: "preparando", note: "nota" },
        { code: "B-1", stage: "enviada", note: null },
      ],
      dismissed: ["D-2"],
    });
  });

  it("dejar de seguir, borrar la nota y vaciar descartes", () => {
    expect(
      applyAccountOps(account, [
        { type: "update", code: "A-1", change: { note: "  " } },
        { type: "clearDiscarded" },
      ]),
    ).toEqual({ follows: [{ code: "A-1", stage: "preparando", note: null }], dismissed: [] });
    expect(applyAccountOps(account, [{ type: "follow", code: "A-1", following: false }]).follows).toEqual([]);
  });
});
