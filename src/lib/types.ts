export type RubricRef = {
  slug: string;
  name: string;
  /** Código UNSPSC que disparó la clasificación (L-4, "por qué aparece"). */
  matchedCode?: string | null;
};

export type CategoryRef = {
  code: string;
  name: string;
};

export type TenderItem = {
  id: string;
  externalItemCode: string | null;
  productCode: string | null;
  category: CategoryRef | null;
  productName: string;
  description: string | null;
  quantity: number | null;
  unitOfMeasure: string | null;
};

/** Fechas clave documentadas en `Fechas.*` del diccionario oficial (sólo las informadas). */
export type TenderKeyDates = Partial<{
  questionsStart: string;
  questionsEnd: string;
  answersPublished: string;
  siteVisit: string;
  documentsDelivery: string;
  technicalOpening: string;
  economicOpening: string;
  estimatedAward: string;
  awardedAt: string;
  estimatedSigning: string;
  /** Compra Ágil: cierre del primer llamado, si difiere del cierre vigente. */
  firstCallClosing: string;
  /** Compra Ágil: cierre programado del segundo llamado. */
  secondCallClosing: string;
}>;

/** Condiciones documentadas en el diccionario oficial (códigos, no texto libre). */
export type TenderConditions = Partial<{
  estimationType: number;
  paymentModality: number;
  contractDuration: number;
  contractDurationUnit: number;
  renewable: boolean;
  subcontracting: boolean;
  stages: number;
  deadlineExtension: boolean;
  complaints: number;
  siteVisitAddress: string;
  buyingUnit: string;
  /** Compra Ágil: dirección y plazo de entrega (días), llamado vigente (1 o 2) y ofertas recibidas. */
  deliveryAddress: string;
  deliveryDays: number;
  call: number;
  offersReceived: number;
}>;

/** Adjudicación a nivel de licitación (sin datos de proveedores, que pueden ser personas). */
export type TenderAward = Partial<{
  date: string;
  number: string;
  /** NumeroOferentes: cantidad de ofertas recibidas. */
  bidders: number;
  actUrl: string;
}>;

export type TenderEventKind =
  | "closing_extended"
  | "closing_changed"
  | "status_changed"
  | "amount_changed"
  | "items_changed"
  | "awarded"
  | "revoked";

export type TenderEvent = {
  kind: TenderEventKind;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  detectedAt: string;
  source: string;
};

/** Cambio reciente resumido para el listado (uno por tipo, últimos 7 días). */
export type RecentEvent = { kind: TenderEventKind; detectedAt: string };

export type Tender = {
  id: string;
  externalCode: string;
  title: string;
  description: string | null;
  status: string;
  statusCode: number | null;
  tenderType: string | null;
  organizationCode: string | null;
  organizationName: string | null;
  region: string | null;
  commune: string | null;
  publishedAt: string;
  closingAt: string | null;
  estimatedAmount: number | null;
  /** 1 = el organismo publica el monto; 0 = no lo publica; null = no informado. */
  amountVisibility: 0 | 1 | null;
  currency: string | null;
  officialUrl: string | null;
  enrichmentStatus: "pending" | "complete" | "partial" | "failed" | "abandoned";
  rubrics: RubricRef[];
  categories: CategoryRef[];
  items?: TenderItem[];
  lastSyncedAt: string;
  firstSeenAt?: string | null;
  keyDates?: TenderKeyDates;
  conditions?: TenderConditions;
  award?: TenderAward | null;
  events?: TenderEvent[];
  recentEvents?: RecentEvent[];
  /** Extracto con coincidencias marcadas entre \u0002 y \u0003 (Q-3). */
  snippet?: string | null;
  /** Campos donde coincidió la búsqueda: title, items, description, organization, code. */
  matchedFields?: string[];
  rank?: number | null;
};

export const SORT_VALUES = ["relevance", "recent", "closing", "amount_desc", "amount_asc"] as const;
export type SortValue = (typeof SORT_VALUES)[number];

export const VIGENCIA_VALUES = ["abiertas", "cierran-hoy", "cierran-48h"] as const;
export type VigenciaValue = (typeof VIGENCIA_VALUES)[number];

export const PAGE_SIZE_VALUES = [25, 50] as const;

/** Mecanismo de compra: licitaciones (API v1), Compra Ágil (API v2) o ambos. */
export const MECHANISM_VALUES = ["licitacion", "compra_agil", "todas"] as const;
export type MechanismValue = (typeof MECHANISM_VALUES)[number];

export type TenderFilters = {
  q?: string;
  code?: string;
  rubric?: string;
  category?: string;
  region?: string;
  commune?: string;
  organization?: string;
  status?: string;
  minAmount?: number;
  maxAmount?: number;
  currency?: string;
  tenderType?: string;
  publishedFrom: string;
  publishedTo: string;
  closingFrom?: string;
  closingTo?: string;
  vigencia?: VigenciaValue;
  withAmount?: boolean;
  /** Novedades desde la última visita (G-2): primera vez vista por LicitaFoco después de esta fecha. */
  seenAfter?: string;
  /** Sin valor equivale a "licitacion" (comportamiento anterior a Compra Ágil). */
  mechanism?: MechanismValue;
  /**
   * Interno, nunca viene de la URL: "any" busca con alguna de las palabras. La capa de datos lo
   * activa sólo cuando ninguna coincide con todas (ver getDashboardData).
   */
  match?: "any";
  sort: SortValue;
  page: number;
  pageSize: number;
};

export type TenderSearchResult = {
  items: Tender[];
  total: number;
  page: number;
  pageSize: number;
};

export type SimilarTender = {
  externalCode: string;
  title: string;
  organizationName: string | null;
  region: string | null;
  closingAt: string | null;
  estimatedAmount: number | null;
  amountVisibility: 0 | 1 | null;
  currency: string | null;
};

export type ExportRow = {
  externalCode: string;
  title: string;
  status: string;
  tenderType: string | null;
  organizationName: string | null;
  region: string | null;
  commune: string | null;
  publishedAt: string;
  closingAt: string | null;
  estimatedAmount: number | null;
  currency: string | null;
  amountVisibility: 0 | 1 | null;
  rubrics: string | null;
  officialUrl: string | null;
};

export type SuggestionKind = "organismo" | "comuna" | "categoria";

export type DashboardMetrics = {
  recent: number;
  open: number;
  closingSoon: number;
  closingToday: number;
  publishedToday: number;
};

export type FilterOption = {
  value: string;
  label: string;
  count?: number;
};

export type FilterOptions = {
  rubrics: FilterOption[];
  categories: FilterOption[];
  regions: FilterOption[];
  communes: FilterOption[];
  organizations: FilterOption[];
  statuses: FilterOption[];
  currencies: FilterOption[];
  tenderTypes: FilterOption[];
};

/** Valor de una faceta con su conteo para la búsqueda actual (sin su propio filtro). */
export type FacetCount = {
  value: string;
  label: string;
  count: number;
};

/** Licitaciones que cierran un día calendario (hora de Chile). */
export type ClosingDay = {
  date: string;
  count: number;
};

export type SearchFacets = {
  total: number;
  /** Hoy y los 13 días siguientes, sin el filtro de fecha de cierre. */
  closingDays: ClosingDay[];
  /** Cierran después del último día de la agenda. */
  closingLater: number;
  regions: FacetCount[];
  rubrics: FacetCount[];
  tenderTypes: FacetCount[];
  /**
   * Conteo por mecanismo con los demás filtros (sin el propio): alimenta las pestañas. Puede traer
   * "todas" explícito cuando no es la suma (búsqueda con alguna de las palabras).
   */
  mechanisms: FacetCount[];
};

export type SyncStatus = {
  /** Última ejecución útil (success o partial). */
  lastSuccessfulAt: string | null;
  lastFullSuccessAt?: string | null;
  lastAttemptAt: string | null;
  lastFinishedAt?: string | null;
  status: "success" | "partial" | "failed" | "running" | "never";
};

export type DataMode = "live" | "demo" | "unconfigured" | "error";

export type DashboardData = {
  search: TenderSearchResult;
  metrics: DashboardMetrics;
  options: FilterOptions;
  /** Estado de la sincronización de licitaciones (la cabecera y el aviso de datos atrasados). */
  sync: SyncStatus;
  /** Estado de la sincronización de Compra Ágil, que corre aparte y puede ir a otro ritmo. */
  syncCompraAgil?: SyncStatus;
  /** Ninguna coincidió con todas las palabras y se muestran las que tienen alguna. */
  looseMatch?: boolean;
  /** Conteos de la búsqueda actual; `null` si no se pudieron calcular (la búsqueda sigue). */
  facets: SearchFacets | null;
  mode: DataMode;
  /** Mensaje seguro para el usuario; el detalle técnico sólo queda en los logs del servidor. */
  errorMessage?: string;
  incidentId?: string;
};
