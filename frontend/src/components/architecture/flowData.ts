import {
  Bot,
  BarChart3,
  Database,
  Gauge,
  GitBranch,
  Layers,
  MessageSquareText,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Split,
} from "lucide-react";

export type FlowTab = "dashboard" | "chatbot";

export type FlowStageData = {
  id: string;
  step: string;
  label: string;
  sublabel: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  trace: string;
  specs: string[];
  techNote: string;
};

export type FlowDefinition = {
  id: FlowTab;
  tabLabel: string;
  subtitle: string;
  traceTitle: string;
  stages: FlowStageData[];
};

export const DASHBOARD_FLOW: FlowDefinition = {
  id: "dashboard",
  tabLabel: "Dashboard Flow",
  subtitle: "From daily synthetic orders in Supabase to live KPIs and charts.",
  traceTitle: "Completed revenue",
  stages: [
    {
      id: "daily-run",
      step: "01",
      label: "Daily Run",
      sublabel: "GitHub Actions simulator",
      badge: "~8 AM ET",
      icon: GitBranch,
      summary:
        "Once a day, a scheduled workflow simulates new customers, orders, and status updates. Duplicate dates are skipped automatically so runs stay safe to retry.",
      trace: "Synthetic customers, orders, and status updates generated for today",
      specs: [
        "ingestion/daily_ingest.py",
        "daily_ingest.yml",
        "08:07 & 08:29 ET crons",
        "skipped=true on dupes",
      ],
      techNote:
        "Uses a deterministic daily RNG (not an external API pull) and checks raw.ingestion_runs before appending.",
    },
    {
      id: "raw-history",
      step: "02",
      label: "Raw History",
      sublabel: "Append-only raw schema",
      badge: "raw",
      icon: Database,
      summary:
        "Incoming events are appended to Supabase Postgres without overwriting past statuses. That keeps a full audit trail alongside a log of every run.",
      trace: "raw.orders + raw.order_items (append-only rows)",
      specs: [
        "raw.orders",
        "raw.order_items",
        "raw.customers",
        "raw.products",
        "raw.ingestion_runs",
      ],
      techNote:
        "dbt checks freshness on customers, orders, and order_items (30h warn / 72h error); raw.products is static.",
    },
    {
      id: "clean-connect",
      step: "03",
      label: "Clean & Connect",
      sublabel: "staging views → core tables",
      badge: "dbt",
      icon: Layers,
      summary:
        "dbt keeps each order's latest status in staging views, then builds core star-schema tables. After each build, dbt runs 153 automated checks across staging, core, and marts.",
      trace: "stg_orders latest status → core.fct_orders (is_completed_order)",
      specs: [
        "staging.* (4 views, 44 tests)",
        "core.* (5 tables, 53 tests)",
        "3 SQL assertions",
        "dbt run → dbt test",
      ],
      techNote:
        "dbt test runs immediately after dbt run (not a blue-green swap), followed by dbt docs generate for manifest.json.",
    },
    {
      id: "split-paths",
      step: "04",
      label: "Split Serving Paths",
      sublabel: "core for UI, marts for chat",
      badge: "branch",
      icon: Split,
      summary:
        "The dashboard reads directly from core star-schema tables with no extra view layer in between. Separate marts tables serve the chatbot only, with unit_cost and supplier dropped for governance.",
      trace: "core.fct_orders SUM(order_total_amount) FILTER (WHERE is_completed_order)",
      specs: [
        "core.* (5 tables, 53 tests)",
        "marts.obt_orders",
        "marts.dim_customers",
        "unit_cost & supplier dropped",
      ],
      techNote:
        "Dashboard aggregates come straight from tested core tables; marts tables add 53 YAML tests of their own.",
    },
    {
      id: "metrics-api",
      step: "05",
      label: "Read-Only API",
      sublabel: "FastAPI GET /metrics",
      badge: "Render",
      icon: Server,
      summary:
        "The backend serves cached JSON over a 5-second read-only Postgres transaction. It runs parameterized queries directly on core.* tables for all dashboard views and reads raw.ingestion_runs for last-updated time.",
      trace: "GET /metrics → JSON kpi.total_revenue",
      specs: [
        "GET /metrics",
        "45s TTL / 128 LRU",
        "120/min limit",
        "SET TRANSACTION READ ONLY",
        "5s timeout",
      ],
      techNote:
        "One unified core.* query path serves both unfiltered and filtered slices (by year, segment, region, and category).",
    },
    {
      id: "live-dashboard",
      step: "06",
      label: "Live Dashboard",
      sublabel: "React KPIs & charts",
      badge: "Vercel",
      icon: BarChart3,
      summary:
        "Your browser renders KPI cards, monthly trends, the gross-to-net bridge, category mix, and ledger tables. Completed-only applies to Revenue and AOV defaults; Total orders, Gross, and status breakdowns include other statuses.",
      trace: '"Completed revenue" KPI card + % of gross badge',
      specs: [
        "DashboardPage.tsx",
        "MonthlyTrendSection.tsx",
        "RevenueBridge.tsx",
        "CategoryMix.tsx",
        "LedgerTableCard.tsx",
      ],
      techNote:
        "Interactive year, segment, region, and category filters re-query GET /metrics via parameterized SQL.",
    },
  ],
};

export const CHATBOT_FLOW: FlowDefinition = {
  id: "chatbot",
  tabLabel: "Chatbot Flow",
  subtitle: "How a plain-English question becomes safe, read-only SQL and a verified answer.",
  traceTitle: '"What was revenue by category in 2025?"',
  stages: [
    {
      id: "ask-context",
      step: "01",
      label: "Ask & Context",
      sublabel: "UI composer & follow-ups",
      badge: "UI",
      icon: MessageSquareText,
      summary:
        "Type a plain-English question up to 500 characters. For follow-ups, the composer attaches up to 4 prior turns that included SQL so the assistant keeps your context.",
      trace: '{ question: "What was revenue by category in 2025?", history: [] }',
      specs: ["Composer.tsx", "max 500 chars", "up to 4 SQL turns", "POST /query"],
      techNote:
        "Supports stopping in-flight requests via AbortController and displays staged progress feedback.",
    },
    {
      id: "limit-cache",
      step: "02",
      label: "Limit & Cache",
      sublabel: "Rate limit & LRU cache",
      badge: "Render",
      icon: Gauge,
      summary:
        "FastAPI checks the per-IP rate limit and looks for an identical recent request in memory. Cache hits (including refusals) return immediately without calling OpenAI or Postgres.",
      trace: "Passes 30/min check → cache miss → continues to SQL generation",
      specs: ["POST /query", "30/min rate limit", "300s TTL", "256-entry LRU", "429 + Retry-After"],
      techNote:
        "Cache keys hash the model, reasoning effort, normalized question, and conversation history with SHA-256.",
    },
    {
      id: "write-sql",
      step: "03",
      label: "Write SQL",
      sublabel: "OpenAI + dbt schema docs",
      badge: "LLM #1",
      icon: Bot,
      summary:
        "OpenAI reads only the documented marts.obt_orders and marts.dim_customers schemas plus the live date range to write one Postgres query. Missing fields like cost, margin, or supplier return CANNOT_ANSWER.",
      trace:
        "SELECT category, SUM(line_item_revenue) FROM marts.obt_orders WHERE is_completed_order = true AND order_date >= DATE '2025-01-01' AND order_date < DATE '2026-01-01' GROUP BY category",
      specs: [
        "gpt-6-luna",
        "manifest.json",
        "marts.obt_orders",
        "marts.dim_customers",
        "CANNOT_ANSWER",
      ],
      techNote:
        "Uses OpenAI Chat Completions with reasoning_effort=medium and a 45s timeout. Never sees raw, staging, or core.",
    },
    {
      id: "safety-gate",
      step: "04",
      label: "SQL Safety Gate",
      sublabel: "sqlglot AST allowlist",
      badge: "Guard",
      icon: ShieldAlert,
      summary:
        "Before touching Postgres, sqlglot parses the query tree and allows only one read-only SELECT on the two marts tables. It blocks writes, other schemas, dangerous functions, and multi-statement SQL.",
      trace: "Single SELECT on marts.obt_orders verified & canonicalized",
      specs: [
        "backend/app/sql_guard.py",
        "sqlglot AST",
        "1 SELECT / CTE / UNION",
        "blocks pg_ / dblink / INTO",
      ],
      techNote:
        "Returns canonicalized pretty SQL so comments or smuggled tokens cannot pass through. Blocked queries fail without retry.",
    },
    {
      id: "readonly-pg",
      step: "05",
      label: "Read-Only Postgres",
      sublabel: "Sandboxed marts query",
      badge: "Supabase",
      icon: ShieldCheck,
      summary:
        "The verified query runs inside a read-only transaction scoped to the marts schema with a 5-second timeout and 1,000-row cap. If Postgres returns a SQL error, the backend retries generation once.",
      trace: "3 rows returned: Electronics, Furniture, Accessories",
      specs: [
        "SET TRANSACTION READ ONLY",
        "search_path = marts",
        "5s timeout",
        "1,000-row cap",
        "1× repair retry",
      ],
      techNote:
        "Opens a fresh psycopg connection per query (no separate read-only DB role in repo) and always rolls back on close.",
    },
    {
      id: "explain-visualize",
      step: "06",
      label: "Explain & Visualize",
      sublabel: "Summary, chart & telemetry",
      badge: "LLM #2",
      icon: Sparkles,
      summary:
        "A second OpenAI call turns the verified rows into a concise summary with status disclosure and picks KPI, chart, donut, or table view. Anonymous query metadata is logged to SQLite, and the UI adds a View SQL toggle.",
      trace: 'Markdown summary + "Completed orders" badge + Chart | Table (3)',
      specs: [
        "OpenAI JSON mode",
        "max 50 preview rows",
        "telemetry.db (SQLite)",
        "View SQL & scope badge",
      ],
      techNote:
        "Deterministic checks validate chart shape, strip markdown tables, and append Completed-only disclosure when omitted.",
    },
  ],
};

export const FLOW_BY_TAB: Record<FlowTab, FlowDefinition> = {
  dashboard: DASHBOARD_FLOW,
  chatbot: CHATBOT_FLOW,
};
