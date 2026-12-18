import type {
  DashboardData,
  DashboardMetrics,
  FilterOption,
  FilterOptions,
  Tender,
  TenderFilters,
  TenderSearchResult,
} from "@/lib/types";
import { isClosingSoon, santiagoDateKey } from "@/lib/time";

function hoursFrom(now: Date, hours: number): string {
  return new Date(now.getTime() + hours * 3_600_000).toISOString();
}

function tender(
  input: Omit<Tender, "id" | "lastSyncedAt" | "enrichmentStatus"> & { id: string },
  now: Date,
): Tender {
  return {
    ...input,
    enrichmentStatus: input.categories.length ? "complete" : "pending",
    lastSyncedAt: hoursFrom(now, -0.3),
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
  ];
}

function includes(value: string | null | undefined, query: string): boolean {
  return value?.toLocaleLowerCase("es-CL").includes(query.toLocaleLowerCase("es-CL")) ?? false;
}

function uniqueOptions(values: Array<string | null | undefined>): FilterOption[] {
  return [...new Set(values.filter((value): value is string => Boolean(value)))]
    .sort((a, b) => a.localeCompare(b, "es-CL"))
    .map((value) => ({ value, label: value }));
}

export function searchDemo(
  filters: TenderFilters,
  now = new Date(),
): TenderSearchResult {
  const all = demoTenders(now);
  const filtered = all.filter((item) => {
    const published = santiagoDateKey(new Date(item.publishedAt));
    const closing = item.closingAt ? santiagoDateKey(new Date(item.closingAt)) : null;
    const keywordHaystack = [
      item.title,
      item.description,
      item.organizationName,
      item.externalCode,
      ...item.categories.map((category) => category.name),
    ].join(" ");

    return (
      published >= filters.publishedFrom &&
      published <= filters.publishedTo &&
      (!filters.q || includes(keywordHaystack, filters.q)) &&
      (!filters.code || includes(item.externalCode, filters.code)) &&
      (!filters.rubric || item.rubrics.some((rubric) => rubric.slug === filters.rubric)) &&
      (!filters.category ||
        item.categories.some((category) => category.code.startsWith(filters.category ?? ""))) &&
      (!filters.region || item.region === filters.region) &&
      (!filters.commune || item.commune === filters.commune) &&
      (!filters.organization || item.organizationName === filters.organization) &&
      (!filters.status || item.status === filters.status) &&
      (filters.minAmount === undefined ||
        (item.estimatedAmount !== null && item.estimatedAmount >= filters.minAmount)) &&
      (filters.maxAmount === undefined ||
        (item.estimatedAmount !== null && item.estimatedAmount <= filters.maxAmount)) &&
      (!filters.currency || item.currency === filters.currency) &&
      (!filters.tenderType || item.tenderType === filters.tenderType) &&
      (!filters.closingFrom || (closing !== null && closing >= filters.closingFrom)) &&
      (!filters.closingTo || (closing !== null && closing <= filters.closingTo))
    );
  });

  filtered.sort((a, b) => {
    if (filters.sort === "closing") {
      return (a.closingAt ?? "9999").localeCompare(b.closingAt ?? "9999");
    }
    if (filters.sort === "amount_desc") {
      return (b.estimatedAmount ?? -1) - (a.estimatedAmount ?? -1);
    }
    if (filters.sort === "amount_asc") {
      return (a.estimatedAmount ?? Number.MAX_SAFE_INTEGER) -
        (b.estimatedAmount ?? Number.MAX_SAFE_INTEGER);
    }
    return b.publishedAt.localeCompare(a.publishedAt);
  });

  const offset = (filters.page - 1) * filters.pageSize;
  return {
    items: filtered.slice(offset, offset + filters.pageSize),
    total: filtered.length,
    page: filters.page,
    pageSize: filters.pageSize,
  };
}

export function demoMetrics(now = new Date()): DashboardMetrics {
  const all = demoTenders(now);
  return {
    recent: all.length,
    open: all.filter(
      (item) => item.statusCode === 5 && (!item.closingAt || new Date(item.closingAt) > now),
    ).length,
    closingSoon: all.filter((item) => item.statusCode === 5 && isClosingSoon(item.closingAt, now)).length,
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
    organizations: uniqueOptions(all.map((item) => item.organizationName)),
    statuses: uniqueOptions(all.map((item) => item.status)),
    currencies: uniqueOptions(all.map((item) => item.currency)),
    tenderTypes: uniqueOptions(all.map((item) => item.tenderType)),
  };
}

export function dashboardDemo(filters: TenderFilters, now = new Date()): DashboardData {
  return {
    search: searchDemo(filters, now),
    metrics: demoMetrics(now),
    options: demoOptions(now),
    sync: {
      lastSuccessfulAt: hoursFrom(now, -0.3),
      lastAttemptAt: hoursFrom(now, -0.3),
      status: "success",
    },
    mode: "demo",
  };
}

export function demoTenderByCode(code: string, now = new Date()): Tender | null {
  return demoTenders(now).find((item) => item.externalCode === code) ?? null;
}
