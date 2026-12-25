export type HistoryTurn = {
  question: string;
  sql: string;
};

export type QueryResponse =
  | {
      status: "ok";
      answer: string;
      preferred_view: "summary" | "table" | "chart";
      visualization: "kpi" | "chart" | "donut" | "table";
      sql: string;
      rows: Record<string, unknown>[];
      truncated: boolean;
      query_id?: string;
      cached?: boolean;
    }
  | { status: "cannot_answer"; reason: string; query_id?: string; cached?: boolean };

export class QueryError extends Error {
  statusCode?: number;
  retryAfterSeconds?: number;

  constructor(message: string, options?: { statusCode?: number; retryAfterSeconds?: number }) {
    super(message);
    this.statusCode = options?.statusCode;
    this.retryAfterSeconds = options?.retryAfterSeconds;
  }
}

function describeRequestFailure(endpoint: string, error: unknown): QueryError {
  const reason = error instanceof Error ? error.message : String(error);
  console.error("[orders-chatbot] request failed", {
    endpoint,
    pageOrigin: window.location.origin,
    reason,
    error,
  });
  return new QueryError("Could not reach the analytics backend. Check your connection and try again.");
}

function normalizeQueryResponse(payload: unknown): QueryResponse {
  if (!payload || typeof payload !== "object") {
    throw new QueryError("The response was not in a usable format. Please try again.");
  }
  const data = payload as Record<string, unknown>;
  if (data.status === "cannot_answer") {
    return {
      status: "cannot_answer",
      reason: typeof data.reason === "string" ? data.reason : "This question isn't supported by the available dataset.",
      query_id: typeof data.query_id === "string" ? data.query_id : undefined,
      cached: Boolean(data.cached),
    };
  }
  if (data.status !== "ok") {
    throw new QueryError("The response was not in a usable format. Please try again.");
  }

  const views = ["summary", "table", "chart"] as const;
  const visualizations = ["kpi", "chart", "donut", "table"] as const;
  const preferred_view = views.includes(data.preferred_view as (typeof views)[number])
    ? (data.preferred_view as (typeof views)[number])
    : "summary";
  const visualization = visualizations.includes(data.visualization as (typeof visualizations)[number])
    ? (data.visualization as (typeof visualizations)[number])
    : "table";
  const rows = Array.isArray(data.rows)
    ? data.rows.filter(
        (row): row is Record<string, unknown> => Boolean(row) && typeof row === "object" && !Array.isArray(row),
      )
    : [];
  return {
    status: "ok",
    answer: typeof data.answer === "string" ? data.answer : "",
    preferred_view,
    visualization,
    sql: typeof data.sql === "string" ? data.sql : "",
    rows,
    truncated: Boolean(data.truncated),
    query_id: typeof data.query_id === "string" ? data.query_id : undefined,
    cached: Boolean(data.cached),
  };
}

// VITE_API_BASE is injected at build time. Keep localhost only for local Vite
// development so a deployed build never calls the visitor's own computer.
const configuredApiBase = import.meta.env.VITE_API_BASE?.trim();
const API_BASE = (configuredApiBase || (import.meta.env.DEV ? "http://127.0.0.1:8000" : "")).replace(/\/+$/, "");

export async function askQuestion(
  question: string,
  options?: { history?: HistoryTurn[]; bypassCache?: boolean; signal?: AbortSignal },
): Promise<QueryResponse> {
  if (!API_BASE) {
    throw new QueryError("Backend URL is not configured. Set VITE_API_BASE and redeploy.");
  }

  const endpoint = `${API_BASE}/query`;
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question,
        history: options?.history ?? [],
        bypass_cache: Boolean(options?.bypassCache),
      }),
      signal: options?.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw describeRequestFailure(endpoint, error);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const retryHeader = res.headers.get("Retry-After");
    const parsedRetry = retryHeader ? Number.parseInt(retryHeader, 10) : NaN;
    throw new QueryError(body?.detail ?? "Something went wrong. Please try again.", {
      statusCode: res.status,
      retryAfterSeconds: Number.isFinite(parsedRetry) && parsedRetry > 0 ? parsedRetry : undefined,
    });
  }

  return normalizeQueryResponse(await res.json());
}

export type DashboardFilters = {
  years?: number[];
  segments?: string[];
  regions?: string[];
  categories?: string[];
};

export type DashboardKpi = {
  total_revenue: number;
  gross_revenue: number;
  returned_revenue: number;
  cancelled_revenue: number;
  processing_revenue?: number;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  returned_orders: number;
  processing_orders: number;
  average_order_value: number | null;
  cancel_return_rate_pct: number | null;
  units_sold: number;
  total_customers: number;
  active_customers: number;
  zero_order_customers: number;
  min_order_date: string | null;
  max_order_date: string | null;
};

export type MonthlyMetric = {
  order_month: string;
  total_revenue: number;
  gross_revenue: number;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  returned_orders: number;
  processing_orders: number;
  average_order_value: number | null;
  cancel_return_rate_pct: number | null;
};

export type CategoryMetric = {
  category: string;
  total_revenue: number;
  gross_revenue: number;
  completed_orders: number;
  units_sold: number;
  revenue_share_pct: number | null;
};

export type SegmentRegionMetric = {
  segment: string;
  region: string;
  total_revenue: number;
  gross_revenue: number;
  total_orders: number;
  completed_orders: number;
  average_order_value: number | null;
  total_customers: number;
  active_customers: number;
};

export type ProductMetric = {
  product_name: string;
  category: string;
  list_price: number;
  total_revenue: number;
  gross_revenue: number;
  returned_revenue: number;
  cancelled_revenue: number;
  completed_orders: number;
  units_sold: number;
  revenue_share_pct: number | null;
  unit_share_pct: number | null;
};

export type DataProfile = {
  total_line_items: number;
  total_orders: number;
  total_customers: number;
  total_products: number;
  zero_order_customers: number;
  min_order_date: string | null;
  max_order_date: string | null;
  peak_day_date: string | null;
  peak_day_orders: number;
  slice_peak_day_date: string | null;
  slice_peak_day_orders: number;
};

export type DashboardMetrics = {
  kpi: DashboardKpi;
  monthly: MonthlyMetric[];
  by_category: CategoryMetric[];
  by_segment_region: SegmentRegionMetric[];
  by_product?: ProductMetric[];
  data_profile?: DataProfile;
  filters: {
    years: number[];
    segments: string[];
    regions: string[];
    categories: string[];
  };
  options: {
    years: number[];
    segments: string[];
    regions: string[];
    categories: string[];
  };
  last_ingested_at: string | null;
  definition_note: string;
};

export async function fetchDashboardMetrics(
  filters: DashboardFilters = {},
  signal?: AbortSignal,
): Promise<DashboardMetrics> {
  if (!API_BASE) {
    throw new QueryError("Backend URL is not configured. Set VITE_API_BASE and redeploy.");
  }

  const params = new URLSearchParams();
  for (const y of filters.years ?? []) params.append("year", String(y));
  for (const s of filters.segments ?? []) params.append("segment", s);
  for (const r of filters.regions ?? []) params.append("region", r);
  for (const c of filters.categories ?? []) params.append("category", c);

  const qs = params.toString();
  const endpoint = `${API_BASE}/metrics${qs ? `?${qs}` : ""}`;
  let res: Response;
  try {
    res = await fetch(endpoint, { signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw describeRequestFailure(endpoint, error);
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new QueryError(body?.detail ?? "Could not load live metrics.", { statusCode: res.status });
  }

  return (await res.json()) as DashboardMetrics;
}
