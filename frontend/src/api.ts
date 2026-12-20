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
