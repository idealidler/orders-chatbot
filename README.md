# Order Ledger — Orders Chatbot

Full-stack e-commerce analytics combining a live **KPI Dashboard** (`#dashboard`) and a read-only **Text-to-SQL Analytics Chatbot** (`#chat`) built with **Supabase Postgres, dbt, FastAPI, OpenAI, and React**.

**Live Demo:** [orders-chatbot-five.vercel.app](https://orders-chatbot-five.vercel.app)

> **Canonical metric definition:** All revenue and AOV metrics count **Completed orders only** (`is_completed_order = true` / `order_status = 'Completed'`), unless a user explicitly toggles gross/status-specific views or asks about another status.

---

## Overview & Key Features

### KPI Dashboard (`#dashboard`, default route)
- **Multi-select filters & coverage bar:** Filter by `Year`, `Segment`, `Region`, and `Category` with an active-filter popover, manual refresh, and a dismissible cold-start banner for free-tier hosting.
- **4 KPI summary cards:** Completed revenue (with `% of gross`), Total orders (with open `Processing` badge), Average order value (Completed only), and Cancel / return rate (warning highlight at `>= 18%`).
- **Monthly trend chart:** `Revenue` / `Orders` / `AOV` tabs, `Area` / `Bar` toggle, optional `Gross` overlay (off by default on Revenue), `Full scale` vs `Capped` toggle (when spike `> 1.5x` non-peak max), continuous calendar axis with shaded gap months, spike badges, partial latest-month indicator, and click-to-filter years.
- **Gross-to-Net reconciliation:** Status tracker bar and bar chart comparing `Gross`, `Completed`, `Returned`, `Cancelled`, and `Processing`, plus active/zero-order account reach.
- **Category breakdown:** `Revenue` / `Units` toggle with click-to-cross-filter proportional rows and realization rates.
- **Tabbed ledger table (with per-tab CSV export):**
  - **Product:** Searchable, sortable SKU table with per-row shortcut to ask SQL chat about a product.
  - **Annual rollup:** Partial-year badges and period-matched YoY deltas.
  - **Segment matrix:** `Revenue`, `Rev / acct`, `AOV`, `Orders`, and `Active %` heat-tinted Segment x Region grid with click-to-cross-filter cells.
- **Follow-up SQL cards:** Jump straight into `#chat` with pre-filled prompts.

### Text-to-SQL Chat (`#chat`)
- **Thread-aware Q&A:** 4 starter prompt cards, auto-growing composer (max 500 chars), `Stop` button (`AbortController`), and up to 4 prior `{question, sql}` turns for follow-ups.
- **Verified trust signals:** Deterministic status-scope badge, `Cached` badge, row-cap warning, `View SQL` toggle with syntax formatting and copy button, and up to 3 zero-cost deterministic follow-up chips.
- **Adaptive visualizations:** Recharts KPI cards, area/bar time series, horizontal categorical bars, donut charts (2–6 slices), and sortable/paginated tables (10 rows/page) with CSV export (formula-injection neutralized for leading `= + - @ \t \r`).
- **Safe refusals & retries:** Clear `Outside available dataset` refusal cards with suggested questions (for out-of-scope metrics like profit margin, cost, discount, shipping, or supplier), plus error retry with live countdown on HTTP `429`.

### Navigation & Built-in Reference
- Collapsible sidebar (desktop rail + mobile drawer) with `#dashboard` / `#chat` hash routing, live warehouse counts, and latest ingestion timestamp (`last_ingested_at`).
- Right-hand **Reference Drawer** with **Data definitions** (25 searchable A–Z metrics with SQL logic), **Data & schema** (`marts.obt_orders` and `marts.dim_customers` column groups + sample queries), and **Methodology**.
- Header **Architecture** modal (closed by default, interactive 6-stage flow) and persisted **Dark/Light theme** toggle (`localStorage` key `orders-chat-theme`).

---

## Architecture

```mermaid
flowchart TB
  subgraph Pipeline["Data Ingestion and Transformation"]
    Ingest["ingestion/ (backfill + daily_ingest via GitHub Actions)"]
    Raw["Supabase Postgres: raw schema (append-only + raw.ingestion_runs)"]
    Stg["dbt staging views (deduplicated latest state)"]
    Core["dbt core star schema (dims, facts, time spine)"]
    Marts["dbt marts tables (obt_orders, dim_customers)"]
    Metrics["dbt metrics views + semantic_models.yml"]
    Manifest["target/manifest.json (LLM schema grounding)"]

    Ingest --> Raw --> Stg --> Core
    Core --> Marts
    Core --> Metrics
    Marts --> Manifest
  end

  subgraph API["FastAPI Backend (backend/app/)"]
    MetricsAPI["GET /metrics (120 req/60s, 45s LRU cache)"]
    QueryAPI["POST /query (30 req/60s, 300s LRU cache)"]
    LLM["OpenAI gpt-6-luna (SQL gen, 1-shot repair, JSON summary)"]
    Guard["sqlglot PostgreSQL AST allowlist (marts only)"]
    RO["Read-only psycopg runner (5s timeout, 1000-row cap)"]
    Tel["JSON logs + SQLite telemetry.db"]
  end

  UI["React 19 + Vite 8 + Recharts 3 UI (#dashboard / #chat)"]

  UI -->|"Filter params"| MetricsAPI
  MetricsAPI -->|"Unfiltered views"| Metrics
  MetricsAPI -->|"Filtered = ANY(%s)"| Core

  UI -->|"Question + last 4 turns"| QueryAPI
  QueryAPI --> Manifest
  QueryAPI --> LLM --> Guard --> RO --> Marts
  RO -->|"DBError retry (max 1)"| LLM
  QueryAPI --> Tel
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Database** | Supabase Postgres (Session pooler, port 5432, `sslmode=require`) |
| **Ingestion** | Python 3.11, `psycopg[binary]==3.3.11`, `python-dotenv==1.2.3` |
| **Transform & Governance** | `dbt-core==1.12.5`, `dbt-postgres==1.11.0`, `dbt-labs/dbt_utils` `1.4.1` |
| **Backend API** | `fastapi==0.141.1`, `uvicorn==0.53.0`, `pydantic==2.13.5`, `openai==3.16.1` (default `gpt-6-luna`, `reasoning_effort=medium`), `sqlglot==30.18.0`, stdlib SQLite (WAL) |
| **Frontend** | `react@^19.2.8`, `vite@^8.3.0`, `typescript@~6.0.2`, `tailwindcss@^4.3.3`, `recharts@^3.11.3`, `lucide-react@^1.96.0`, `react-markdown@^10.1.0`, `oxlint@^1.81.0` |
| **CI/CD & Hosting** | GitHub Actions (Python 3.11, Node 22), Render (`render.yaml`, free plan), Vercel |

---

## Repository Structure

```text
Orders-chatbot/
├── .env.example                    # Root env template (backend, dbt, ingestion)
├── .github/workflows/
│   ├── ci.yml                      # CI: dbt, backend tests, eval dry-run, frontend lint/build
│   └── daily_ingest.yml            # Scheduled daily ingest + dbt run/test/docs
├── render.yaml                     # Render web service blueprint for FastAPI backend
├── ingestion/
│   ├── requirements.txt            # Minimal standalone loader deps
│   ├── db.py                       # Postgres helper, raw.ingestion_runs audit, CLI ping
│   ├── backfill.py                 # One-time CSV seed backfill into raw.*
│   └── daily_ingest.py             # Daily synthetic CDC-style generator
├── orders_chatbot/                 # dbt-postgres project (see orders_chatbot/README.md)
│   ├── dbt_project.yml             # Layer materializations & custom schemas
│   ├── profiles.yml                # Postgres prod profile driven by DBT_PG_* env vars
│   ├── dbt_runner.py               # Maps SUPABASE_DB_URL -> DBT_PG_* and invokes dbt
│   ├── macros/                     # generate_int_sk, generate_schema_name
│   ├── models/
│   │   ├── staging/                # 4 deduplicated views + sources.yml (44 tests)
│   │   ├── core/                   # 5 star-schema tables (53 tests)
│   │   ├── marts/                  # 2 Text-to-SQL mart tables (53 tests)
│   │   └── metrics/                # 4 BI views + semantic_models.yml (9 metrics)
│   ├── seeds/                      # raw_customers (500), raw_orders (2,500), raw_order_items (7,407), raw_products (9)
│   └── tests/                      # 3 singular SQL reconciliation assertions
├── backend/
│   ├── requirements.txt            # FastAPI, OpenAI, sqlglot, psycopg, dbt-core/postgres
│   ├── app/
│   │   ├── config.py               # Env loading, Settings dataclass, allowlists
│   │   ├── main.py                 # FastAPI app, CORS, /health, /metrics, /query
│   │   ├── db.py                   # Read-only query runner + dashboard metrics queries
│   │   ├── guards.py               # SlidingWindowRateLimiter & LRU/TTL QueryCache
│   │   ├── sql_guard.py            # sqlglot AST allowlist & canonicalizer
│   │   ├── schema_context.py       # Reads marts docs from manifest.json + live date range
│   │   ├── llm.py                  # SQL gen, 1-shot repair, summary, viz/status guards
│   │   └── telemetry.py            # Structured JSON logs + WAL SQLite query store
│   ├── evals/
│   │   ├── cases.json              # 24 golden NL-to-SQL eval cases (6 categories)
│   │   └── run_eval.py             # Offline --dry-run ref SQL check & live accuracy runner
│   └── tests/test_backend.py       # 27 unit, API, and live DB tests
└── frontend/                       # React + Vite + Tailwind app (see frontend/README.md)
    ├── .env.example                # VITE_API_BASE template
    └── src/                        # Routing, hooks, API client, dashboard & chat components
```

---

## Data Pipeline & Model

### Ingestion (`ingestion/`)
- **Idempotent audit log:** `raw.ingestion_runs` tracks every batch (`batch_id`, `source_name`, `run_date`, `status`, row counts, errors). Rerunning a succeeded date is skipped unless `--force` is passed.
- **Historical backfill (`backfill.py`):** Bulk-loads `orders_chatbot/seeds/` CSVs into `raw.customers` (500), `raw.orders` (2,500), and `raw.order_items` (7,407) via Postgres `COPY`.
  > **Prerequisite:** `backfill.py` reads `raw_products.csv` only to map `product_name` to `product_id`; it does **not** populate `raw.products`. Ensure the `raw` schema tables and `raw.products` rows already exist before running `daily_ingest.py` or dbt.
- **Daily synthetic stream (`daily_ingest.py`):** Appends 1–4 new customers, status-update CDC rows for 2–6 older `Processing` orders (78% Completed, 14% Returned, 8% Cancelled), and 5–15 new orders (1–5 line items, qty 1–4). Uses deterministic RNG (`run_date.toordinal()`, overridable via `--seed`).

### dbt Layers (`orders_chatbot/`)
Custom schemas are written verbatim via `macros/generate_schema_name.sql` (no `marts_` prefix). **153 dbt data tests** run across the warehouse (44 staging + 53 core + 53 marts + 3 singular reconciliation tests).

| Schema | Objects | Purpose |
| --- | --- | --- |
| `raw` | `customers`, `orders`, `order_items`, `products`, `ingestion_runs` | Append-only source tables (`sources.yml` enforces `30h`/`72h` freshness on daily tables in CI & `daily_ingest.yml`; static `raw.products` excluded) |
| `staging` (views) | `stg_customers`, `stg_products`, `stg_orders`, `stg_order_items` | Latest row per business key (`DISTINCT ON ... ORDER BY source_updated_at DESC, _raw_id DESC`), typed with 60-bit surrogate keys |
| `core` (tables) | `core_dim_customers` (aliased `core.dim_customers`), `dim_products`, `dim_date`, `fct_orders`, `fct_order_items` | Star schema + MetricFlow time spine (`2023-01-01` to `2028-12-31`); powers filtered dashboard queries |
| `marts` (tables) | `obt_orders` (line-item grain), `dim_customers` (customer grain incl. zero-order) | **Only schema accessible to Text-to-SQL.** Intentionally excludes `unit_cost` and `supplier` from `dim_products` so margin/cost/supplier questions refuse cleanly |
| `metrics` (views) | `kpi_summary`, `monthly_orders`, `revenue_by_category`, `revenue_by_segment_region` + `semantic_models.yml` | Unfiltered dashboard KPIs and 3 semantic models / 9 metrics |

---

## API Endpoints

FastAPI app: `Orders Chatbot API` (`backend/app/main.py`).

| Method & Path | Rate Limit (default) | Cache | Description |
| --- | --- | --- | --- |
| `GET /health` | None | None | Probes `marts.obt_orders` (3s timeout) and `manifest.json`. Returns `200` (`status: "ok"`, `database`, `manifest`, `model`) or `503` (`status: "degraded"`). |
| `GET /metrics` | `120 / 60s` per IP (`max(4x, 120)`) | 45s TTL / 128 max | Dashboard payload (`kpi`, `monthly`, `by_category`, `by_segment_region`, `by_product`, `data_profile`, `filters`, `options`, `last_ingested_at`, `definition_note`). Accepts repeatable or comma-separated `year`, `segment`, `region`, `category`. |
| `POST /query` | `30 / 60s` per IP | 300s TTL / 256 max | Body: `{question (1..500), history (0..4 {question, sql}), bypass_cache?}`. Returns `200` with `status: "ok"` (`answer`, `preferred_view`, `visualization`, `sql`, `rows`, `truncated`, `query_id`, `cached`) or `status: "cannot_answer"` (`reason`, `query_id`, `cached`). Errors: `422`, `429` (`Retry-After`), `500`, `502`. |

**SQL safety guardrails (`sql_guard.py`, `db.py`, `llm.py`):**
- `sqlglot` AST allowlist (`postgres` dialect): single `SELECT` / set operation, `marts` schema only, tables restricted to `{obt_orders, dim_customers}`; blocks DDL/DML, `INTO`, `LOCK`, placeholders, table-valued functions, and system / `pg_` / `lo_` / `dblink` functions.
- Sandboxed read-only Postgres execution: `SET TRANSACTION READ ONLY`, `SET LOCAL search_path = marts`, `SET LOCAL statement_timeout = 5000ms`, `max_rows = 1000` (fetches 1,001 to detect truncation), `max_llm_rows = 50`.
- Bounded `max_sql_retries = 1` LLM repair on PostgreSQL `DBError` (re-validated by `sql_guard`).
- Deterministic answer post-processing strips leaked Markdown pipe tables, appends `*(Completed orders only.)*` when omitted, and enforces visualization rules from actual result shape.

---

## Prerequisites & Local Setup

- **Python 3.11+**, **Node 22+** (matching CI), an **OpenAI API key**, and a **Supabase Postgres** database (Session pooler URI, port 5432) with `raw` tables and `raw.products` populated.

```bash
# 1. Python virtual environment & dependencies
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
# (Or standalone ingestion deps only: pip install -r ingestion/requirements.txt)

# 2. Environment files
cp .env.example .env                    # set OPENAI_API_KEY and SUPABASE_DB_URL
cp frontend/.env.example frontend/.env  # optional; dev defaults to http://127.0.0.1:8000

# 3. Ingestion
.venv/bin/python -m ingestion.db                                      # connectivity check
.venv/bin/python -m ingestion.backfill [--force]                      # one-time CSV backfill
.venv/bin/python -m ingestion.daily_ingest [--run-date YYYY-MM-DD] [--force] [--seed N]

# 4. dbt (use dbt_runner.py so SUPABASE_DB_URL maps to DBT_PG_*)
.venv/bin/python orders_chatbot/dbt_runner.py deps
.venv/bin/python orders_chatbot/dbt_runner.py run --target prod
.venv/bin/python orders_chatbot/dbt_runner.py test --target prod
.venv/bin/python orders_chatbot/dbt_runner.py docs generate --target prod

# 5. Backend (terminal 1)
cd backend
uvicorn app.main:app --reload --port 8000

# 6. Frontend (terminal 2)
cd frontend
npm install
npm run dev
```

### Verification & Eval Commands

```bash
# Backend unit, API, and live DB tests (27 tests; requires Supabase + manifest.json)
.venv/bin/python -m unittest discover -s backend/tests -v

# Golden SQL eval suite (24 cases)
.venv/bin/python backend/evals/run_eval.py --dry-run   # reference SQL check (Supabase only, no OpenAI)
.venv/bin/python backend/evals/run_eval.py             # live eval (supports --model, --reasoning-effort, --case, --cases, --output)

# Frontend checks (from frontend/)
npm run lint
npm run build
npm run preview
```

---

## Configuration & Environment Variables

### Backend, dbt & Ingestion (root `.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `OPENAI_API_KEY` | Yes | — | OpenAI API authentication key |
| `SUPABASE_DB_URL` | Yes | — | Supabase Postgres Session pooler URI (port 5432) |
| `OPENAI_MODEL` | No | `gpt-6-luna` | OpenAI model used for SQL generation and synthesis |
| `OPENAI_REASONING_EFFORT` | No | `medium` | Reasoning effort (`none`/blank falls back to `temperature=0`) |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Comma-separated allowed origins (`CORS_ORIGIN` alias accepted) |
| `DBT_MANIFEST_PATH` | No | `orders_chatbot/target/manifest.json` | Override path to dbt `manifest.json` |
| `TELEMETRY_DB_PATH` | No | `backend/data/telemetry.db` | Override path to SQLite query telemetry DB |
| `RATE_LIMIT_REQUESTS` | No | `30` | `/query` limit per IP per window (`/metrics` gets `max(4x, 120)`) |
| `RATE_LIMIT_WINDOW_SECONDS` | No | `60` | Sliding rate-limit window duration in seconds |
| `CACHE_TTL_SECONDS` | No | `300` | `/query` LRU cache TTL in seconds |
| `CACHE_MAX_ENTRIES` | No | `256` | `/query` LRU cache max entries |
| `PORT` | Hosting | — | Port bound by `uvicorn` on Render |

`orders_chatbot/profiles.yml` reads `DBT_PG_HOST`, `DBT_PG_PORT` (default `5432`), `DBT_PG_USER`, `DBT_PG_PASSWORD`, and `DBT_PG_DBNAME` (default `postgres`). `orders_chatbot/dbt_runner.py` populates these automatically from `SUPABASE_DB_URL`.

### Frontend (`frontend/.env`)

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE` | Prod build | Dev: `http://127.0.0.1:8000` / Prod: `""` | FastAPI backend base URL (prod returns a config error if unset) |

---

## CI/CD & Scheduled Workflows

- **CI (`.github/workflows/ci.yml`)** — runs on `push` to `main`/`dev` and all `pull_request`s (requires repo secret `SUPABASE_DB_URL`; no `OPENAI_API_KEY` needed):
  - `data-and-backend` (Python 3.11): installs `backend/requirements.txt`, runs `dbt_runner.py` (`deps`, `source freshness`, `run`, `test`, `docs generate`), runs `unittest` suite, runs `run_eval.py --dry-run`.
  - `frontend` (Node 22): `npm ci`, `npm run lint`, `npm run build`.
- **Daily Raw Ingestion & dbt Transform (`.github/workflows/daily_ingest.yml`)** — requires repo secret `SUPABASE_DB_URL`, concurrency group `daily-ingest`, 10-minute timeout:
  - Includes two staggered, off-minute GitHub `on.schedule` **backup** ticks in Eastern Time (`cron: "7 8 * * *"` and `cron: "29 8 * * *"`, both with `timezone: "America/New_York"` — automatically adjusts for EST/EDT). Because GitHub's native cron scheduler is best-effort and can drop runs, pair it with an external primary scheduler calling `workflow_dispatch` at `08:00 America/New_York` (see below).
  - Supports manual `workflow_dispatch` with optional `run_date` (`YYYY-MM-DD`) and `force` (boolean).
  - **Double-fire fast-path:** `ingestion/daily_ingest.py` writes `skipped=true` to `GITHUB_OUTPUT` when exiting early because `run_date` already succeeded (without `--force`), and `skipped=false` when ingesting a batch. The dbt step (`deps`, `source freshness`, `run`, `test`, `docs generate`) checks `if: steps.ingest.outputs.skipped != 'true'`, so backup triggers skip redundant dbt rebuilds cleanly.

#### External Scheduler Setup (One-Time, Recommended Primary)

Both options trigger the existing `workflow_dispatch` endpoint (keeping Python + dbt in GitHub Actions) using a fine-grained GitHub PAT scoped strictly to `idealidler/orders-chatbot` with **`Actions: Read and write`** permission (rotate before expiry).

- **Option A — `cron-job.org` (recommended primary on Free Tier):** Free, native `America/New_York` DST handling, failure alerts, and sends external traffic every morning to keep Supabase Free Tier awake.
  - Schedule: daily at `08:00` (`America/New_York`).
  - Method & URL: `POST https://api.github.com/repos/idealidler/orders-chatbot/actions/workflows/daily_ingest.yml/dispatches`
  - Body: `{"ref":"main"}`
  - Headers: `Authorization: Bearer <PAT>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`, `Content-Type: application/json`, `User-Agent: cron-job-org`
- **Option B — Supabase `pg_cron` + `pg_net` + `vault` (self-contained alternative):** No extra vendor account. **Free Tier caveat:** Supabase pauses Free Tier projects after 7 days without external DB/API requests, and `pg_cron` does **not** count as activity (non-issue on Pro). Because `pg_cron` runs in UTC, schedule both `12:00Z` and `13:00Z` with a timezone guard so it fires once daily at 8:00 AM Eastern year-round:
  ```sql
  -- Enable pg_cron and pg_net extensions first, then store the PAT in Vault:
  select vault.create_secret('<PAT>', 'github_actions_pat');

  select cron.schedule(
    'daily-ingest-dispatch',
    '0 12,13 * * *',
    $$
    select net.http_post(
      url := 'https://api.github.com/repos/idealidler/orders-chatbot/actions/workflows/daily_ingest.yml/dispatches',
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'github_actions_pat' limit 1),
        'Accept', 'application/vnd.github+json',
        'X-GitHub-Api-Version', '2022-11-28',
        'Content-Type', 'application/json',
        'User-Agent', 'supabase-pg-net'
      ),
      body := '{"ref":"main"}'::jsonb
    )
    where extract(hour from (now() at time zone 'America/New_York')) = 8;
    $$
  );
  ```

---

## Deployment

- **Frontend (Vercel):** Deployed at `https://orders-chatbot-five.vercel.app`. Configure build-time env var `VITE_API_BASE` pointing to the Render service URL.
- **Backend (Render via `render.yaml`):** Free-tier Python web service (`orders-chatbot-backend`).
  - Build command installs `backend/requirements.txt` and runs `dbt_runner.py deps && dbt_runner.py docs generate --target prod` so `manifest.json` exists on startup.
  - Start command: `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
  - Set `OPENAI_API_KEY`, `SUPABASE_DB_URL`, and `CORS_ORIGINS` (`sync: false`). Verify readiness at `GET /health`.
  - CORS allows `CORS_ORIGINS` plus regex matching `https://([a-zA-Z0-9-]+\.)?vercel\.app$`, `localhost`, and `127.0.0.1` ports (`GET`, `POST`, `OPTIONS`).
