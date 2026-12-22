import type {
  DashboardData,
  DashboardMetrics,
  ExportRow,
  FilterOption,
  FilterOptions,
  MechanismValue,
  SearchFacets,
  SimilarTender,
  SuggestionKind,
  Tender,
  TenderFilters,
  TenderSearchResult,
} from "@/lib/types";
import { isCompraAgil, looseMechanismCounts, MECHANISM_COPY, mechanismOf } from "@/lib/mechanism";
import { anyWordQuery, expandSearch, fold, orBranches, significantWords } from "@/lib/search-query";
import { isClosingSoon, santiagoDateKey, shiftDateKey } from "@/lib/time";

function hoursFrom(now: Date, hours: number): string {
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}

type DemoInput = Omit<Tender, "id" | "lastSyncedAt" | "enrichmentStatus" | "amountVisibility" | "recentEvents"> & {
  id: string;
  amountVisibility?: Tender["amountVisibility"];
};

function tender(input: DemoInput, now: Date): Tender {
  return {
    ...input,
    amountVisibility: input.amountVisibility ?? (input.estimatedAmount === null ? null : 1),
    // El código UNSPSC que justifica cada rubro, como lo guarda tender_rubrics.matched_code.
    rubrics: input.rubrics.map((rubric) => ({
      ...rubric,
      matchedCode: rubric.matchedCode ?? input.categories[0]?.code ?? null,
    })),
    enrichmentStatus: input.categories.length ? "complete" : "pending",
    lastSyncedAt: hoursFrom(now, -0.3),
    // LicitaFoco la vio por primera vez poco después de publicada.
    firstSeenAt: input.firstSeenAt ?? new Date(new Date(input.publishedAt).getTime() + 1_800_000).toISOString(),
    keyDates: input.keyDates ?? {},
    conditions: input.conditions ?? {},
    award: input.award ?? null,
    events: input.events ?? [],
    recentEvents: (input.events ?? []).map((event) => ({ kind: event.kind, detectedAt: event.detectedAt })),
  };
}

export function demoTenders(now = new Date()): Tender[] {
  return [
    tender(
      {
        id: "demo-1",
        externalCode: "DEMO-1042-18-LE26",
        title: "Servicio de desarrollo y mantenimiento de plataforma municipal",
        description:
          "Contratación de servicios de análisis, desarrollo, pruebas, soporte y mantenimiento evolutivo para una plataforma de atención ciudadana.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LE",
        organizationCode: "DEMO-MUNI-01",
        organizationName: "Municipalidad de ejemplo",
        region: "Región Metropolitana de Santiago",
        commune: "Santiago",
        publishedAt: hoursFrom(now, -8),
        closingAt: hoursFrom(now, 30),
        keyDates: {
          questionsStart: hoursFrom(now, -7),
          questionsEnd: hoursFrom(now, 6),
          answersPublished: hoursFrom(now, 12),
          technicalOpening: hoursFrom(now, 30.02),
          economicOpening: hoursFrom(now, 30.02),
          estimatedAward: hoursFrom(now, 30 + 240),
        },
        conditions: {
          estimationType: 2,
          paymentModality: 1,
          contractDuration: 12,
          contractDurationUnit: 4,
          renewable: false,
          subcontracting: true,
          stages: 1,
          deadlineExtension: true,
          complaints: 0,
          buyingUnit: "Departamento de informática de ejemplo",
        },
        estimatedAmount: 48_000_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [{ slug: "desarrollo-software", name: "Desarrollo de software" }],
        categories: [{ code: "81111500", name: "Ingeniería de software o hardware" }],
        items: [
          {
            id: "demo-1-item-1",
            externalItemCode: "1",
            productCode: "81111504",
            category: { code: "81111500", name: "Ingeniería de software o hardware" },
            productName: "Servicios de programación de aplicaciones",
            description: "Desarrollo evolutivo, control de calidad y soporte por 12 meses.",
            quantity: 12,
            unitOfMeasure: "Mes",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-2",
        externalCode: "DEMO-2231-44-LP26",
        title: "Conservación de caminos rurales y obras de drenaje",
        description:
          "Ejecución de faenas de conservación periódica, saneamiento de fajas y reposición de obras de drenaje en rutas rurales.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LP",
        organizationCode: "DEMO-MOP-02",
        organizationName: "Dirección regional de vialidad de ejemplo",
        region: "Región del Biobío",
        commune: "Los Ángeles",
        publishedAt: hoursFrom(now, -28),
        closingAt: hoursFrom(now, 120),
        events: [
          {
            kind: "closing_extended",
            field: "closing_at",
            oldValue: hoursFrom(now, 72),
            newValue: hoursFrom(now, 120),
            detectedAt: hoursFrom(now, -3),
            source: "activas",
          },
        ],
        estimatedAmount: 1_250_000_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [
          { slug: "construccion-infraestructura", name: "Construcción e infraestructura" },
        ],
        categories: [{ code: "72141000", name: "Servicios de construcción de carreteras" }],
        items: [
          {
            id: "demo-2-item-1",
            externalItemCode: "1",
            productCode: "72141003",
            category: { code: "72141000", name: "Servicios de construcción de carreteras" },
            productName: "Mantenimiento de carreteras",
            description: "Conservación de caminos y obras anexas.",
            quantity: 1,
            unitOfMeasure: "Global",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-3",
        externalCode: "DEMO-5510-9-LE26",
        title: "Suministro de insumos clínicos para atención primaria",
        description:
          "Adquisición programada de insumos clínicos desechables para establecimientos de atención primaria.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LE",
        organizationCode: "DEMO-SALUD-03",
        organizationName: "Servicio de salud de ejemplo",
        region: "Región de Valparaíso",
        commune: "Valparaíso",
        publishedAt: hoursFrom(now, -52),
        closingAt: hoursFrom(now, 18),
        estimatedAmount: null,
        amountVisibility: 0,
        currency: "CLP",
        officialUrl: null,
        rubrics: [{ slug: "salud-insumos-medicos", name: "Salud e insumos médicos" }],
        categories: [{ code: "42142500", name: "Agujas de inyección y aspiración" }],
        items: [
          {
            id: "demo-3-item-1",
            externalItemCode: "1",
            productCode: "42142523",
            category: { code: "42142500", name: "Agujas de inyección y aspiración" },
            productName: "Aguja hipodérmica",
            description: null,
            quantity: 50_000,
            unitOfMeasure: "Unidad",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-4",
        externalCode: "DEMO-7782-6-L126",
        title: "Servicio de transporte para actividades educativas",
        description:
          "Traslado de estudiantes y equipos docentes a actividades curriculares dentro de la región.",
        status: "Cerrada",
        statusCode: 6,
        tenderType: "L1",
        organizationCode: "DEMO-EDU-04",
        organizationName: "Servicio local de educación de ejemplo",
        region: "Región de Los Lagos",
        commune: "Puerto Montt",
        publishedAt: hoursFrom(now, -78),
        closingAt: hoursFrom(now, -4),
        events: [
          {
            kind: "status_changed",
            field: "status",
            oldValue: "Publicada",
            newValue: "Cerrada",
            detectedAt: hoursFrom(now, -3.5),
            source: "activas",
          },
        ],
        estimatedAmount: 19_500_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [
          { slug: "transporte-logistica", name: "Transporte y logística" },
          { slug: "educacion", name: "Educación" },
        ],
        categories: [{ code: "78111800", name: "Transporte de pasajeros por carretera" }],
        items: [
          {
            id: "demo-4-item-1",
            externalItemCode: "1",
            productCode: "78111802",
            category: { code: "78111800", name: "Transporte de pasajeros por carretera" },
            productName: "Servicios de buses contratados",
            description: "Rutas urbanas e interurbanas bajo demanda.",
            quantity: 85,
            unitOfMeasure: "Servicio",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-5",
        externalCode: "DEMO-3107-15-LE26",
        title: "Renovación de equipamiento de red y telecomunicaciones",
        description:
          "Suministro, instalación y configuración de equipamiento de comunicaciones para dependencias regionales.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LE",
        organizationCode: "DEMO-GORE-05",
        organizationName: "Gobierno regional de ejemplo",
        region: "Región de Antofagasta",
        commune: "Antofagasta",
        publishedAt: hoursFrom(now, -104),
        closingAt: hoursFrom(now, 72),
        estimatedAmount: 62_000,
        currency: "USD",
        officialUrl: null,
        rubrics: [
          { slug: "tecnologia-informatica", name: "Tecnología e informática" },
          { slug: "telecomunicaciones", name: "Telecomunicaciones" },
        ],
        categories: [{ code: "43222600", name: "Equipo de servicio de red" }],
        items: [
          {
            id: "demo-5-item-1",
            externalItemCode: "1",
            productCode: "43222609",
            category: { code: "43222600", name: "Equipo de servicio de red" },
            productName: "Enrutadores de red",
            description: "Equipos, licenciamiento y puesta en marcha.",
            quantity: 24,
            unitOfMeasure: "Unidad",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-6",
        externalCode: "DEMO-9901-3-L126",
        title: "Servicio integral de aseo para dependencias administrativas",
        description:
          "Servicio recurrente de aseo, sanitización y provisión de consumibles en oficinas administrativas.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "L1",
        organizationCode: "DEMO-SEREMI-06",
        organizationName: "Secretaría regional ministerial de ejemplo",
        region: "Región de Coquimbo",
        commune: "La Serena",
        publishedAt: hoursFrom(now, -140),
        closingAt: hoursFrom(now, 96),
        estimatedAmount: 9_800_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [],
        categories: [],
        items: [],
      },
      now,
    ),
    tender(
      {
        id: "demo-7",
        externalCode: "DEMO-4410-2-LQ26",
        title: "Arriendo de maquinaria de aseo industrial para recintos deportivos",
        description:
          "Arriendo de barredoras, lavadoras de piso e hidrolavadoras con mantención incluida para recintos deportivos regionales.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LQ",
        organizationCode: "DEMO-IND-07",
        organizationName: "Instituto regional de deportes de ejemplo",
        region: "Región de Ñuble",
        commune: "Chillán",
        publishedAt: hoursFrom(now, -20),
        closingAt: hoursFrom(now, 50),
        estimatedAmount: 2_450.5,
        currency: "CLF",
        officialUrl: null,
        rubrics: [{ slug: "aseo-mantenimiento", name: "Aseo y mantenimiento" }],
        categories: [{ code: "47121700", name: "Equipos de limpieza de pisos" }],
        items: [
          {
            id: "demo-7-item-1",
            externalItemCode: "1",
            productCode: "47121701",
            category: { code: "47121700", name: "Equipos de limpieza de pisos" },
            productName: "Barredoras industriales",
            description: "Arriendo mensual con operador y mantención.",
            quantity: 6,
            unitOfMeasure: "Mes",
          },
        ],
      },
      now,
    ),
    tender(
      {
        id: "demo-8",
        externalCode: "DEMO-6120-5-LE26",
        title: "Adquisición de computadores portátiles para liceos técnicos",
        description: "Compra de notebooks con garantía de tres años y software de gestión escolar.",
        status: "Publicada",
        statusCode: 5,
        tenderType: "LE",
        organizationCode: "DEMO-EDU-08",
        organizationName: "Servicio local de educación de ejemplo",
        region: "Región de Arica y Parinacota",
        commune: "Arica",
        publishedAt: hoursFrom(now, -60),
        closingAt: hoursFrom(now, 200),
        estimatedAmount: 820,
        currency: "UTM",
        officialUrl: null,
        rubrics: [{ slug: "tecnologia-informatica", name: "Tecnología e informática" }],
        categories: [{ code: "43211500", name: "Computadores" }],
        items: [
          {
            id: "demo-8-item-1",
            externalItemCode: "1",
            productCode: "43211503",
            category: { code: "43211500", name: "Computadores" },
            productName: "Computador portátil",
            description: "Notebook de 14 pulgadas, 16 GB de RAM.",
            quantity: 120,
            unitOfMeasure: "Unidad",
          },
        ],
      },
      now,
    ),
    // Compras ágiles (API v2): sin tipo de licitación ni código de organismo; monto disponible.
    tender(
      {
        id: "demo-ca-1",
        externalCode: "DEMO-2676-1008-COT26",
        title: "Tres escritorios con instalación para oficina comunitaria",
        description: "Escritorios de melamina con instalación incluida. Adjuntar cotización detallada y ficha técnica.",
        status: "Publicada",
        statusCode: 5,
        tenderType: null,
        organizationCode: null,
        organizationName: "Municipalidad de ejemplo",
        region: "Región Metropolitana de Santiago",
        commune: null,
        publishedAt: hoursFrom(now, -5),
        closingAt: hoursFrom(now, 22),
        estimatedAmount: 240_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [{ slug: "mobiliario-oficina", name: "Mobiliario y oficina" }],
        categories: [{ code: "56101700", name: "Muebles de oficina" }],
        items: [
          {
            id: "demo-ca-1-item-1",
            externalItemCode: "1",
            productCode: "56101703",
            category: { code: "56101700", name: "Muebles de oficina" },
            productName: "Escritorios",
            description: "Escritorio con instalación.",
            quantity: 3,
            unitOfMeasure: "EA",
          },
        ],
        keyDates: { secondCallClosing: hoursFrom(now, 46) },
        conditions: {
          buyingUnit: "Departamento de adquisiciones",
          deliveryAddress: "Avenida de ejemplo 753",
          deliveryDays: 2,
          call: 1,
          offersReceived: 0,
        },
      },
      now,
    ),
    tender(
      {
        id: "demo-ca-2",
        externalCode: "DEMO-2467-916-COT26",
        title: "Adquisición de artículos de aseo para consultorio",
        description: null,
        status: "Publicada",
        statusCode: 5,
        tenderType: null,
        organizationCode: null,
        organizationName: "Servicio de salud de ejemplo",
        region: "Región de Valparaíso",
        commune: null,
        publishedAt: hoursFrom(now, -26),
        closingAt: hoursFrom(now, 4),
        estimatedAmount: 48_480,
        currency: "CLP",
        officialUrl: null,
        rubrics: [],
        categories: [],
        items: [],
        conditions: { buyingUnit: "Abastecimiento", call: 2, offersReceived: 1 },
        keyDates: { firstCallClosing: hoursFrom(now, -20) },
      },
      now,
    ),
    tender(
      {
        id: "demo-ca-3",
        externalCode: "DEMO-3159-169-COT26",
        title: "Elementos de salvataje para piscina municipal",
        description: null,
        status: "Proveedor seleccionado",
        statusCode: 8,
        tenderType: null,
        organizationCode: null,
        organizationName: "Corporación deportiva de ejemplo",
        region: "Región de Arica y Parinacota",
        commune: null,
        publishedAt: hoursFrom(now, -90),
        closingAt: hoursFrom(now, -40),
        estimatedAmount: 610_000,
        currency: "CLP",
        officialUrl: null,
        rubrics: [],
        categories: [],
        items: [],
        conditions: { buyingUnit: "Unidad de compras", call: 1, offersReceived: 4 },
      },
      now,
    ),
  ];
}

export { fold };

function uniqueOptions(values: Array<string | null | undefined>): FilterOption[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b, "es-CL"))
    .map((value) => ({ value, label: value }));
}

type ParsedQuery = { terms: string[]; phrases: string[]; excluded: string[] };

/** Versión simplificada de `websearch_to_tsquery`: términos, "frases" y -exclusiones. */
export function parseQuery(q: string): ParsedQuery {
  const phrases = [...q.matchAll(/"([^"]+)"/g)].map((match) => fold(match[1]).trim()).filter(Boolean);
  const rest = q.replace(/"[^"]*"/g, " ");
  const tokens = rest.split(/\s+/).filter(Boolean);
  return {
    phrases,
    excluded: tokens.filter((token) => token.startsWith("-") && token.length > 1).map((token) => fold(token.slice(1))),
    terms: tokens.filter((token) => !token.startsWith("-") && token.length > 1).map(fold),
  };
}

function itemsText(item: Tender): string {
  return (item.items ?? []).map((line) => `${line.productName} ${line.description ?? ""} ${line.category?.name ?? ""}`).join(" ");
}

const FIELD_WEIGHTS: Array<[string, number, (item: Tender) => string]> = [
  ["title", 4, (item) => item.title],
  ["items", 2, itemsText],
  ["description", 1, (item) => item.description ?? ""],
  ["organization", 0.5, (item) => `${item.organizationName ?? ""} ${item.externalCode}`],
];

type DemoMatch = { rank: number; fields: string[]; snippet: string | null };

/**
 * Puntaje, campos coincidentes y extracto marcado (\u0002…\u0003) para una consulta. Con `any`
 * basta una de las palabras, como "alguna de las palabras" en SQL.
 */
export function matchTender(item: Tender, query: ParsedQuery, any = false): DemoMatch | null {
  const needles = [...query.terms, ...query.phrases];
  const all = fold(FIELD_WEIGHTS.map(([, , get]) => get(item)).join(" "));
  if (query.excluded.some((term) => all.includes(term))) return null;
  if (!(any ? needles.some((needle) => all.includes(needle)) : needles.every((needle) => all.includes(needle)))) return null;
  let rank = 0;
  const fields: string[] = [];
  for (const [field, weight, get] of FIELD_WEIGHTS) {
    const text = fold(get(item));
    const hits = needles.filter((needle) => text.includes(needle)).length;
    if (hits) {
      rank += hits * weight;
      fields.push(field);
    }
  }
  const source = [item.description ?? "", itemsText(item)].find((text) => needles.some((needle) => fold(text).includes(needle)));
  return { rank, fields, snippet: source ? markSnippet(source, needles) : null };
}

function markSnippet(text: string, needles: string[]): string {
  const folded = fold(text);
  // `fold` conserva la longitud en español (NFD + quitar marcas), así que los índices coinciden.
  const ranges = needles
    .flatMap((needle) => {
      const found: Array<[number, number]> = [];
      let index = folded.indexOf(needle);
      while (index !== -1 && found.length < 3) {
        found.push([index, index + needle.length]);
        index = folded.indexOf(needle, index + needle.length);
      }
      return found;
    })
    .sort((a, b) => a[0] - b[0]);
  const start = Math.max(0, (ranges[0]?.[0] ?? 0) - 60);
  const end = Math.min(text.length, start + 220);
  let result = "";
  let cursor = start;
  for (const [from, to] of ranges) {
    if (from < cursor || to > end) continue;
    result += text.slice(cursor, from) + "\u0002" + text.slice(from, to) + "\u0003";
    cursor = to;
  }
  result += text.slice(cursor, end);
  return `${start > 0 ? "… " : ""}${result.trim()}${end < text.length ? " …" : ""}`;
}

/**
 * Búsqueda de la demo con la semántica de SQL: la original (o "alguna de las palabras" si
 * `match` es "any") más las variantes con sinónimos, que exigen todas sus palabras. Lo que
 * calza con la original va primero, como el +1 de relevancia en `private.tender_search`.
 */
function demoMatcher(filters: TenderFilters): ((item: Tender) => DemoMatch | null) | null {
  if (!filters.q) return null;
  const words = filters.match === "any" ? significantWords(filters.q) : [];
  const any = words.length >= 2;
  // Cada búsqueda es una lista de ramas unidas por "or"; basta con que coincida una.
  const branches = (q: string) => orBranches(q).map(parseQuery);
  const original: ParsedQuery[] = any ? [{ terms: words, phrases: [], excluded: [] }] : branches(filters.q);
  const variants = expandSearch(filters.q).variants.map(branches);
  const best = (item: Tender, queries: ParsedQuery[], anyWord = false) =>
    queries
      .map((query) => matchTender(item, query, anyWord))
      .reduce<DemoMatch | null>((top, match) => (match && (!top || match.rank > top.rank) ? match : top), null);
  return (item) => {
    const exact = best(item, original, any);
    if (exact) return { ...exact, rank: exact.rank + 100 };
    for (const variant of variants) {
      const match = best(item, variant);
      if (match) return match;
    }
    return null;
  };
}

function itemMechanism(item: Tender): "licitacion" | "compra_agil" {
  return isCompraAgil(item.externalCode) ? "compra_agil" : "licitacion";
}

function isOpen(item: Tender, now: Date): boolean {
  return item.statusCode === 5 && (!item.closingAt || new Date(item.closingAt) > now);
}

function filterDemo(filters: TenderFilters, now: Date): Tender[] {
  const all = demoTenders(now);
  // D-11: igual que en SQL, los montos sólo se comparan dentro de una moneda (CLP por defecto).
  const amountCurrency =
    filters.currency ?? (filters.minAmount !== undefined || filters.maxAmount !== undefined ? "CLP" : undefined);
  const matcher = demoMatcher(filters);
  const today = santiagoDateKey(now);
  const mechanism = mechanismOf(filters);
  const result: Tender[] = [];
  for (const source of all) {
    const item = { ...source };
    const published = santiagoDateKey(new Date(item.publishedAt));
    const closing = item.closingAt ? santiagoDateKey(new Date(item.closingAt)) : null;
    if (matcher) {
      const match = matcher(item);
      if (!match) continue;
      item.rank = match.rank;
      item.matchedFields = match.fields;
      item.snippet = match.snippet;
    }
    const vigente = isOpen(item, now);
    const keep =
      (mechanism === "todas" || itemMechanism(item) === mechanism) &&
      published >= filters.publishedFrom &&
      published <= filters.publishedTo &&
      (!filters.code || fold(item.externalCode).includes(fold(filters.code))) &&
      (!filters.rubric || item.rubrics.some((rubric) => rubric.slug === filters.rubric)) &&
      (!filters.category || item.categories.some((category) => category.code.startsWith(filters.category ?? ""))) &&
      (!filters.region || item.region === filters.region) &&
      (!filters.commune || item.commune === filters.commune) &&
      (!filters.organization ||
        item.organizationCode === filters.organization ||
        item.organizationName === filters.organization) &&
      (!filters.status || item.status === filters.status) &&
      (!amountCurrency || item.currency === amountCurrency) &&
      (filters.minAmount === undefined || (item.estimatedAmount !== null && item.estimatedAmount >= filters.minAmount)) &&
      (filters.maxAmount === undefined || (item.estimatedAmount !== null && item.estimatedAmount <= filters.maxAmount)) &&
      (!filters.withAmount || item.estimatedAmount !== null) &&
      (!filters.tenderType || item.tenderType === filters.tenderType) &&
      (!filters.closingFrom || (closing !== null && closing >= filters.closingFrom)) &&
      (!filters.closingTo || (closing !== null && closing <= filters.closingTo)) &&
      (!filters.seenAfter || (item.firstSeenAt ?? item.publishedAt) > filters.seenAfter) &&
      (filters.vigencia !== "abiertas" || vigente) &&
      (filters.vigencia !== "cierran-hoy" || (vigente && closing === today)) &&
      (filters.vigencia !== "cierran-48h" || (vigente && isClosingSoon(item.closingAt, now)));
    if (keep) result.push(item);
  }
  return result;
}

function sortDemo(items: Tender[], filters: TenderFilters, now: Date): Tender[] {
  const nowIso = now.toISOString();
  const amountCurrency =
    filters.currency ?? (filters.minAmount !== undefined || filters.maxAmount !== undefined ? "CLP" : undefined);
  const closingBucket = (value: string | null) => (value === null ? 1 : value > nowIso ? 0 : 2);
  const sortCurrency = amountCurrency ?? "CLP";
  return items.sort((a, b) => {
    if (filters.sort === "relevance" && filters.q) {
      const rank = (b.rank ?? 0) - (a.rank ?? 0);
      if (rank !== 0) return rank;
    }
    if (filters.sort === "closing") {
      // F-2: plazos vigentes primero (el más próximo arriba), luego sin fecha, al final los vencidos.
      const bucket = closingBucket(a.closingAt) - closingBucket(b.closingAt);
      if (bucket !== 0) return bucket;
      if (closingBucket(a.closingAt) === 0) return a.closingAt!.localeCompare(b.closingAt!);
      return (b.closingAt ?? "").localeCompare(a.closingAt ?? "");
    }
    if (filters.sort === "amount_desc" || filters.sort === "amount_asc") {
      const sameCurrency = Number(b.currency === sortCurrency) - Number(a.currency === sortCurrency);
      if (sameCurrency !== 0) return sameCurrency;
      const currency = (a.currency ?? "").localeCompare(b.currency ?? "");
      if (currency !== 0) return currency;
      if (filters.sort === "amount_desc") return (b.estimatedAmount ?? -1) - (a.estimatedAmount ?? -1);
      return (a.estimatedAmount ?? Number.MAX_SAFE_INTEGER) - (b.estimatedAmount ?? Number.MAX_SAFE_INTEGER);
    }
    return b.publishedAt.localeCompare(a.publishedAt);
  });
}

export function searchDemo(filters: TenderFilters, now = new Date()): TenderSearchResult {
  const filtered = sortDemo(filterDemo(filters, now), filters, now);
  const offset = (filters.page - 1) * filters.pageSize;
  return {
    items: filtered.slice(offset, offset + filters.pageSize),
    total: filtered.length,
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export function exportDemo(filters: TenderFilters, now = new Date()): { rows: ExportRow[]; total: number } {
  const sort = filters.sort === "relevance" && !filters.q ? "recent" : filters.sort;
  const all = sortDemo(filterDemo(filters, now), { ...filters, sort }, now);
  return {
    total: all.length,
    rows: all.slice(0, 1000).map((item) => ({
      externalCode: item.externalCode,
      title: item.title,
      status: item.status,
      tenderType: item.tenderType,
      organizationName: item.organizationName,
      region: item.region,
      commune: item.commune,
      publishedAt: item.publishedAt,
      closingAt: item.closingAt,
      estimatedAmount: item.estimatedAmount,
      currency: item.currency,
      amountVisibility: item.amountVisibility,
      rubrics: item.rubrics.map((rubric) => rubric.name).join(" | ") || null,
      officialUrl: item.officialUrl,
    })),
  };
}

export function followedDemo(codes: string[], now = new Date()): Tender[] {
  const wanted = new Set(codes.slice(0, 100));
  return demoTenders(now)
    .filter((item) => wanted.has(item.externalCode))
    .sort((a, b) => (a.closingAt ?? "9").localeCompare(b.closingAt ?? "9"));
}

export function similarDemo(code: string, limit = 4, now = new Date()): SimilarTender[] {
  const all = demoTenders(now);
  const base = all.find((item) => item.externalCode === code);
  if (!base) return [];
  const categories = new Set(base.categories.map((category) => category.code));
  const rubrics = new Set(base.rubrics.map((rubric) => rubric.slug));
  return all
    .filter(
      (item) =>
        item.externalCode !== code &&
        isOpen(item, now) &&
        (item.categories.some((category) => categories.has(category.code)) ||
          item.rubrics.some((rubric) => rubrics.has(rubric.slug))),
    )
    .slice(0, limit)
    .map((item) => ({
      externalCode: item.externalCode,
      title: item.title,
      organizationName: item.organizationName,
      region: item.region,
      closingAt: item.closingAt,
      estimatedAmount: item.estimatedAmount,
      amountVisibility: item.amountVisibility,
      currency: item.currency,
    }));
}

export function suggestionsDemo(
  kind: SuggestionKind,
  query: { q?: string; region?: string; value?: string; limit?: number },
  now = new Date(),
): FilterOption[] {
  const all = demoTenders(now);
  const counts = new Map<string, FilterOption & { count: number }>();
  const add = (value: string | null, label: string | null) => {
    if (!value || !label) return;
    const current = counts.get(value) ?? { value, label, count: 0 };
    current.count += 1;
    counts.set(value, current);
  };
  for (const item of all) {
    if (kind === "organismo") add(item.organizationCode ?? item.organizationName, item.organizationName);
    if (kind === "comuna" && (!query.region || item.region === query.region)) add(item.commune, item.commune);
    if (kind === "categoria") for (const category of item.categories) add(category.code, `${category.name} · ${category.code}`);
  }
  const needle = query.q ? fold(query.q) : "";
  return [...counts.values()]
    .filter((option) => (!query.value || option.value === query.value) && (!needle || fold(option.label).includes(needle)))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "es-CL"))
    .slice(0, Math.min(Math.max(query.limit ?? 10, 1), 20));
}

export function demoMetrics(now = new Date(), mechanism: MechanismValue = "licitacion"): DashboardMetrics {
  const all = demoTenders(now).filter((item) => mechanism === "todas" || itemMechanism(item) === mechanism);
  return {
    recent: all.length,
    open: all.filter((item) => isOpen(item, now)).length,
    closingSoon: all.filter((item) => item.statusCode === 5 && isClosingSoon(item.closingAt, now)).length,
    closingToday: all.filter(
      (item) =>
        item.statusCode === 5 &&
        item.closingAt !== null &&
        new Date(item.closingAt) > now &&
        santiagoDateKey(new Date(item.closingAt)) === santiagoDateKey(now),
    ).length,
    publishedToday: all.filter((item) => santiagoDateKey(new Date(item.publishedAt)) === santiagoDateKey(now)).length,
  };
}

export function demoOptions(now = new Date()): FilterOptions {
  const all = demoTenders(now);
  const rubrics = new Map(all.flatMap((item) => item.rubrics.map((rubric) => [rubric.slug, rubric.name])));
  const categories = new Map(
    all.flatMap((item) => item.categories.map((category) => [category.code, category.name])),
  );
  return {
    rubrics: [...rubrics].map(([value, label]) => ({ value, label })),
    categories: [...categories].map(([value, label]) => ({ value, label: `${value} · ${label}` })),
    regions: uniqueOptions(all.map((item) => item.region)),
    communes: uniqueOptions(all.map((item) => item.commune)),
    // Igual que en vivo: los catálogos grandes (organismos, comunas, categorías) se piden bajo demanda.
    organizations: uniqueOptions(all.map((item) => item.organizationName)),
    statuses: uniqueOptions(all.map((item) => item.status)),
    currencies: uniqueOptions(all.map((item) => item.currency)),
    tenderTypes: uniqueOptions(all.map((item) => item.tenderType)),
  };
}

function countBy(items: Tender[], key: (item: Tender) => Array<[value: string, label: string]>): SearchFacets["regions"] {
  const counts = new Map<string, { value: string; label: string; count: number }>();
  for (const item of items) {
    for (const [value, label] of key(item)) {
      const current = counts.get(value) ?? { value, label, count: 0 };
      current.count += 1;
      counts.set(value, current);
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "es-CL"));
}

/** Misma semántica que `public.search_facets`: cada faceta sin su propio filtro. */
export function facetsDemo(filters: TenderFilters, now = new Date()): SearchFacets {
  const today = santiagoDateKey(now);
  const last = shiftDateKey(today, 13);
  const withoutClosing = filterDemo({ ...filters, closingFrom: undefined, closingTo: undefined }, now);
  const closingKeys = withoutClosing.map((item) => (item.closingAt ? santiagoDateKey(new Date(item.closingAt)) : null));
  return {
    total: filterDemo(filters, now).length,
    closingDays: Array.from({ length: 14 }, (_, index) => {
      const date = shiftDateKey(today, index);
      return { date, count: closingKeys.filter((key) => key === date).length };
    }),
    closingLater: closingKeys.filter((key) => key !== null && key > last).length,
    regions: countBy(filterDemo({ ...filters, region: undefined, commune: undefined }, now), (item) =>
      item.region ? [[item.region, item.region]] : [],
    ),
    rubrics: countBy(filterDemo({ ...filters, rubric: undefined }, now), (item) =>
      item.rubrics.map((rubric): [string, string] => [rubric.slug, rubric.name]),
    ),
    tenderTypes: countBy(filterDemo({ ...filters, tenderType: undefined }, now), (item) =>
      item.tenderType ? [[item.tenderType, item.tenderType]] : [],
    ),
    mechanisms: countBy(filterDemo({ ...filters, mechanism: "todas" }, now), (item): Array<[string, string]> => [
      [itemMechanism(item), MECHANISM_COPY[itemMechanism(item)].tab],
    ]).sort((a, b) => a.value.localeCompare(b.value)),
  };
}

export function dashboardDemo(
  filters: TenderFilters,
  now = new Date(),
  { allowLoose = true }: { allowLoose?: boolean } = {},
): DashboardData {
  let search = searchDemo(filters, now);
  let facets = facetsDemo(filters, now);
  let looseMatch = false;
  // Igual que getDashboardData: sin coincidencias con todas las palabras, las que tienen alguna.
  if (allowLoose && facets.total === 0 && filters.match !== "any" && anyWordQuery(filters.q)) {
    const loose: TenderFilters = { ...filters, match: "any" };
    const looseFacets = facetsDemo(loose, now);
    if (looseFacets.total > 0) {
      search = searchDemo(loose, now);
      facets = { ...looseFacets, mechanisms: looseMechanismCounts(facets.mechanisms, looseFacets.mechanisms) };
      looseMatch = true;
    }
  }
  const sync = { lastSuccessfulAt: hoursFrom(now, -0.3), lastAttemptAt: hoursFrom(now, -0.3), status: "success" as const };
  return {
    search,
    facets,
    metrics: demoMetrics(now, mechanismOf(filters)),
    options: demoOptions(now),
    sync,
    syncCompraAgil: sync,
    looseMatch,
    mode: "demo",
  };
}

export function demoTenderByCode(code: string, now = new Date()): Tender | null {
  return demoTenders(now).find((item) => item.externalCode === code) ?? null;
}
