import { describe, expect, it } from "vitest";

import { dashboardDemo } from "@/lib/data/demo";
import { filterArgs } from "@/lib/data/live";
import { looseMechanismCounts } from "@/lib/mechanism";
import { parseTenderFilters } from "@/lib/search-params";
import {
  anyWordQuery,
  expandSearch,
  fold,
  MAX_SEARCH_VARIANTS,
  MAX_VARIANT_LENGTH,
  orBranches,
  SYNONYM_GROUPS,
} from "@/lib/search-query";

const now = new Date("2026-12-21T15:00:00Z");
const filters = (raw: Record<string, string>) => parseTenderFilters(raw, now);

describe("sinónimos de compras públicas", () => {
  it("«pagina web» también busca «sitio web» y «portal web», con o sin tildes y en plural", () => {
    expect(expandSearch("pagina web").variants.sort()).toEqual(["portal web", "sitio web"]);
    expect(expandSearch("Páginas Web municipales").variants.sort()).toEqual(["portal web municipales", "sitio web municipales"]);
    expect(expandSearch("pagina web").synonyms.sort()).toEqual(["portal web", "sitio web"]);
  });

  it("cambia sólo palabras completas", () => {
    expect(expandSearch("paseo escolar").variants).toEqual([]);
    expect(expandSearch("aseos").variants).toEqual(["limpieza"]);
  });

  it("no toca lo escrito entre comillas, lo excluido con guion ni un código", () => {
    expect(expandSearch('"pagina web"').variants).toEqual([]);
    expect(expandSearch("aseo -arriendo").variants).toEqual(["limpieza -arriendo"]);
    expect(expandSearch("1057429-2041-COT26").variants).toEqual([]);
  });

  it("combina grupos sin pasar del tope de variantes", () => {
    const { variants } = expandSearch("arriendo de notebook con mantencion");
    expect(variants.length).toBeLessThanOrEqual(MAX_SEARCH_VARIANTS);
    expect(variants).toContain("arrendamiento de notebook con mantencion");
    expect(variants).toContain("arriendo de laptop con mantencion");
    expect(new Set(variants).size).toBe(variants.length);
  });

  it("cada frase de la lista aparece en un solo grupo", () => {
    const phrases = SYNONYM_GROUPS.flat().map(fold);
    expect(new Set(phrases).size).toBe(phrases.length);
  });
});

describe("sinónimos en búsquedas con «or»", () => {
  it("separa las ramas como websearch: fuera de comillas y sin importar mayúsculas", () => {
    expect(orBranches("aseo -arriendo OR pagina web")).toEqual(["aseo -arriendo", "pagina web"]);
    expect(orBranches('"aseo or limpieza" or jardin')).toEqual(['"aseo or limpieza"', "jardin"]);
    expect(orBranches("pagina web")).toEqual(["pagina web"]);
  });

  it("suma cada sinónimo como una rama, sin repetir la búsqueda entera (incidente 44a3d00a)", () => {
    const { variants, synonyms } = expandSearch("software or pagina web or plataforma web or aplicacion movil or desarrollo web");
    expect(variants).toEqual(["sistema informático or sitio web or portal web or app móvil"]);
    expect(synonyms).toEqual(["sitio web", "portal web", "sistema informático", "app móvil"]);
  });

  it("conserva la exclusión dentro de su rama", () => {
    expect(expandSearch("aseo -arriendo or pagina web").variants).toEqual(["limpieza -arriendo or sitio web or portal web"]);
  });

  it("no suma ni anuncia lo que ya está escrito en otra rama", () => {
    expect(expandSearch("aseo or limpieza")).toEqual({ variants: [], synonyms: [] });
  });

  it("reparte las ramas en variantes que caben en el largo y el tope de SQL", () => {
    const { variants } = expandSearch(SYNONYM_GROUPS.map((group) => group[0]).join(" or "));
    expect(variants.length).toBeLessThanOrEqual(MAX_SEARCH_VARIANTS);
    expect(variants.every((variant) => variant.length <= MAX_VARIANT_LENGTH)).toBe(true);
    expect(variants.join(" or ").split(" or ")).toContain("limpieza");
  });
});

describe("alguna de las palabras", () => {
  it("arma un OR de websearch con las palabras con contenido", () => {
    expect(anyWordQuery("Servicio de aseo")).toBe("servicio or aseo");
    expect(anyWordQuery("página web")).toBe("pagina or web");
  });

  it("no aplica a una sola palabra, a comillas, a exclusiones ni a códigos", () => {
    expect(anyWordQuery("aseo")).toBeNull();
    expect(anyWordQuery("de la aseo")).toBeNull();
    expect(anyWordQuery('"aseo industrial"')).toBeNull();
    expect(anyWordQuery("aseo -arriendo")).toBeNull();
    expect(anyWordQuery("1057429-2041-COT26")).toBeNull();
  });
});

describe("parámetros hacia SQL", () => {
  it("sin sinónimos no envía p_q_alt (compatible con una base sin la migración 0008)", () => {
    expect(filterArgs(filters({ q: "drenaje" }))).not.toHaveProperty("p_q_alt");
    expect(filterArgs(filters({ q: "pagina web" })).p_q_alt?.sort()).toEqual(["portal web", "sitio web"]);
  });

  it("con match «any» envía alguna de las palabras y conserva las variantes exactas", () => {
    const args = filterArgs({ ...filters({ q: "pagina web" }), match: "any" });
    expect(args.p_q).toBe("pagina or web");
    expect(args.p_q_alt?.sort()).toEqual(["portal web", "sitio web"]);
  });
});

describe("pestañas al ampliar la búsqueda", () => {
  it("cada pestaña anuncia lo que mostrará: exactas si hay, si no las amplias", () => {
    const strict = [{ value: "licitacion", label: "Licitaciones", count: 1 }];
    const loose = [
      { value: "licitacion", label: "Licitaciones", count: 30 },
      { value: "compra_agil", label: "Compras ágiles", count: 22 },
    ];
    expect(looseMechanismCounts(strict, loose).map((item) => [item.value, item.count])).toEqual([
      ["licitacion", 1],
      ["compra_agil", 22],
      ["todas", 1],
    ]);
    expect(looseMechanismCounts([], loose).map((item) => item.count)).toEqual([30, 22, 52]);
  });
});

describe("demo: sinónimos y respaldo con alguna de las palabras", () => {
  it("encuentra «mantenimiento» al buscar «mantencion» y deja primero las coincidencias exactas", () => {
    const data = dashboardDemo(filters({ q: "mantencion plataforma", mecanismo: "todas" }), now);
    expect(data.looseMatch).toBe(false);
    expect(data.search.items.map((item) => item.title)).toContain("Servicio de desarrollo y mantenimiento de plataforma municipal");
  });

  it("sin coincidencias con todas las palabras muestra las que tienen alguna y lo marca", () => {
    const data = dashboardDemo(filters({ q: "drenaje telecomunicaciones" }), now);
    expect(data.looseMatch).toBe(true);
    expect(data.search.total).toBe(2);
    expect(data.facets?.total).toBe(2);
    expect(data.facets?.mechanisms.find((item) => item.value === "todas")?.count).toBe(2);
  });

  it("entiende «or» como en SQL: basta una rama, y los sinónimos también son ramas", () => {
    const data = dashboardDemo(filters({ q: "drenaje or telecomunicaciones" }), now);
    expect(data.looseMatch).toBe(false);
    expect(data.search.total).toBe(2);
    const synonyms = dashboardDemo(filters({ q: "mantencion or xyzzy", mecanismo: "todas" }), now);
    expect(synonyms.search.items.map((item) => item.title)).toContain("Servicio de desarrollo y mantenimiento de plataforma municipal");
  });

  it("no amplía si hay coincidencias exactas, ni para el feed", () => {
    expect(dashboardDemo(filters({ q: "caminos drenaje" }), now).looseMatch).toBe(false);
    const feed = dashboardDemo(filters({ q: "drenaje telecomunicaciones" }), now, { allowLoose: false });
    expect(feed.looseMatch).toBe(false);
    expect(feed.search.total).toBe(0);
  });
});
