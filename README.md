# Orders Chatbot — Text-to-SQL Analytics Engine

A full-stack Text-to-SQL analytics chatbot for e-commerce data built on **Supabase Postgres + dbt + FastAPI + React**.

## Architecture

```text
ingestion/ (backfill + daily synthetic order stream via GitHub Actions)
  └── Supabase Postgres: raw schema (append-only + ingestion_runs audit table)
        └── dbt staging views (deduplicated latest state per business key)
              └── dbt mart tables (marts schema)
                    ├── marts.obt_orders      (order-item grain: products, orders, revenue, AOV)
                    └── marts.dim_customers   (customer grain: all customers incl. zero-order)
                          └── dbt manifest.json (single source of truth for LLM grounding)

User question (+ last 4 follow-up turns)
  → FastAPI (/query, rate-limited, LRU/TTL cached)
  → OpenAI gpt-6-luna (medium reasoning, metric- & grain-aware prompt)
  → sqlglot AST allowlist (PostgreSQL dialect, single read-only SELECT, marts only)
  → Sandboxed read-only Postgres execution (SET TRANSACTION READ ONLY, statement_timeout)
  → Bounded 1-retry SQL repair on PostgreSQL error
  → Grounded natural-language answer + deterministic status disclosure & viz guard
  → Structured JSON logs + SQLite query telemetry
  → React + Vite + TypeScript UI (KPI / Bar / Donut / Sortable Table + CSV export)
```

## Project structure

```text
Orders-chatbot/
├── .github/workflows/
│   ├── ci.yml                # CI: dbt run/test, backend tests, eval dry-run, frontend build
│   └── daily_ingest.yml      # Daily cron: ingest into raw.* + dbt run/test/docs on Supabase
├── ingestion/                # Standalone Python loader (backfill + daily synthetic stream)
├── orders_chatbot/           # dbt-postgres project (sources, staging, marts, 89 data tests)
│   └── dbt_runner.py         # Runs dbt using the single SUPABASE_DB_URL env var
├── backend/
│   ├── app/
│   │   ├── config.py          # Centralized env settings & allowlists
│   │   ├── guards.py          # Sliding-window rate limiter & LRU/TTL cache
│   │   ├── sql_guard.py       # sqlglot AST allowlist validator (PostgreSQL)
│   │   ├── db.py              # Sandboxed read-only Supabase Postgres runner
│   │   ├── schema_context.py  # dbt manifest loader + live date coverage
│   │   ├── llm.py             # SQL generation, repair, answer synthesis
│   │   ├── telemetry.py       # Structured logs + SQLite query store
│   │   └── main.py            # FastAPI routes (/health, /query)
│   ├── evals/                 # Golden accuracy eval suite (24 cases)
│   ├── tests/                 # Unit & API tests (unittest)
│   └── requirements.txt       # Minimal direct dependencies
├── frontend/                 # React + Vite + TypeScript + Tailwind chat UI
└── render.yaml               # Render deployment spec
```

## Local setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

Copy `.env.example` to `.env` at the repo root and set `OPENAI_API_KEY` and `SUPABASE_DB_URL` (Supabase Session pooler URI, port 5432).

Run ingestion (one-time backfill + daily batch):

```bash
.venv/bin/python -m ingestion.backfill
.venv/bin/python -m ingestion.daily_ingest
```

Run dbt against Supabase Postgres:

```bash
.venv/bin/python orders_chatbot/dbt_runner.py deps
.venv/bin/python orders_chatbot/dbt_runner.py run --target prod
.venv/bin/python orders_chatbot/dbt_runner.py test --target prod
.venv/bin/python orders_chatbot/dbt_runner.py docs generate --target prod
```

Run the backend:

```bash
cd backend
uvicorn app.main:app --reload --port 8000
```

Run backend tests:

```bash
.venv/bin/python -m unittest discover -s backend/tests -v
```

Run the frontend:

```bash
cd frontend
npm install
npm run dev
```

## Deploying

- **Frontend (Vercel):** set build-time env var `VITE_API_BASE=https://<your-render-service>.onrender.com`.
- **Backend (Render):** uses `render.yaml`. Set `OPENAI_API_KEY`, `SUPABASE_DB_URL`, and `CORS_ORIGINS`. Verify readiness at `GET /health`.
- **Daily pipeline (GitHub Actions):** set repo secret `SUPABASE_DB_URL`. `.github/workflows/daily_ingest.yml` runs daily at 13:23 UTC.
