# Orders Chatbot — Text-to-SQL Analytics Engine

A full-stack Text-to-SQL analytics chatbot for e-commerce data built on **dbt + DuckDB + FastAPI + React**.

## Architecture

```text
Raw CSV Seeds (typed)
  └── dbt staging views (stg_customers, stg_orders, stg_order_items)
        └── dbt mart tables
              ├── obt_orders      (order-item grain: products, orders, revenue, AOV)
              └── dim_customers   (customer grain: all customers incl. zero-order)
                    └── dbt manifest.json (single source of truth for LLM grounding)

User question (+ last 4 follow-up turns)
  → FastAPI (/query, rate-limited, LRU/TTL cached)
  → OpenAI gpt-6-luna (medium reasoning, metric- & grain-aware prompt)
  → sqlglot AST allowlist (single read-only SELECT/CTE/set op, allowed marts only)
  → Sandboxed DuckDB execution (read_only=True, enable_external_access=False, timeout)
  → Bounded 1-retry SQL repair on DuckDB error
  → Grounded natural-language answer + deterministic status disclosure & viz guard
  → Structured JSON logs + SQLite query telemetry
  → React + Vite + TypeScript UI (KPI / Bar / Donut / Sortable Table + CSV export)
```

## Project structure

```text
Orders-chatbot/
├── .github/workflows/ci.yml  # CI: dbt test, backend tests, eval dry-run, frontend build
├── orders_chatbot/           # dbt project (seeds, staging, marts, 89 data tests)
├── backend/
│   ├── app/
│   │   ├── config.py          # Centralized env settings & allowlists
│   │   ├── guards.py          # Sliding-window rate limiter & LRU/TTL cache
│   │   ├── sql_guard.py       # sqlglot AST allowlist validator
│   │   ├── db.py              # Sandboxed read-only DuckDB runner
│   │   ├── schema_context.py  # dbt manifest loader + live date coverage
│   │   ├── llm.py             # SQL generation, repair, answer synthesis
│   │   ├── telemetry.py       # Structured logs + SQLite query store
│   │   └── main.py            # FastAPI routes (/health, /query)
│   ├── evals/                 # Golden accuracy eval suite (24 cases)
│   ├── tests/                 # Unit & API tests (unittest)
│   └── requirements.txt       # Minimal direct dependencies
├── frontend/                 # React + Vite + TypeScript + Tailwind chat UI
└── render.yaml               # Render deployment spec (includes dbt test gate)
```

## Local setup

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt

cd orders_chatbot
dbt deps
dbt seed --full-refresh
dbt run
dbt test
dbt docs generate
```

Copy `.env.example` to `.env` at the repo root and set `OPENAI_API_KEY`.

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
- **Backend (Render):** uses `render.yaml` (`dbt seed`, `run`, `test`, `docs generate`). Set `OPENAI_API_KEY` and `CORS_ORIGINS`. Verify readiness at `GET /health`.
