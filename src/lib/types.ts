export type RubricRef = {
  slug: string;
  name: string;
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
  currency: string | null;
  officialUrl: string | null;
  enrichmentStatus: "pending" | "complete" | "partial" | "failed";
  rubrics: RubricRef[];
  categories: CategoryRef[];
  items?: TenderItem[];
  lastSyncedAt: string;
};

export const SORT_VALUES = ["recent", "closing", "amount_desc", "amount_asc"] as const;
export type SortValue = (typeof SORT_VALUES)[number];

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

export type DashboardMetrics = {
  recent: number;
  open: number;
  closingSoon: number;
};

export type FilterOption = {
  value: string;
  label: string;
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

export type SyncStatus = {
  lastSuccessfulAt: string | null;
  lastAttemptAt: string | null;
  status: "success" | "partial" | "failed" | "running" | "never";
};

export type DataMode = "live" | "demo" | "unconfigured" | "error";

export type DashboardData = {
  search: TenderSearchResult;
  metrics: DashboardMetrics;
  options: FilterOptions;
  sync: SyncStatus;
  mode: DataMode;
  errorMessage?: string;
};
