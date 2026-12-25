# `orders_chatbot` — dbt-postgres Project

Transforms append-only e-commerce records in Supabase Postgres (`raw.*`) into governed star-schema tables, Text-to-SQL marts, and dashboard metric views. See the [root README](../README.md) for full system setup and architecture.

> **Important:** Run dbt through `dbt_runner.py` rather than calling `dbt` directly. `dbt_runner.py` parses `SUPABASE_DB_URL` into the `DBT_PG_*` variables expected by `profiles.yml` and sets `DBT_PROFILES_DIR`.

## Running dbt

From the repository root with `SUPABASE_DB_URL` set (in `.env` or environment):

```bash
.venv/bin/python orders_chatbot/dbt_runner.py deps
.venv/bin/python orders_chatbot/dbt_runner.py run --target prod
.venv/bin/python orders_chatbot/dbt_runner.py test --target prod
.venv/bin/python orders_chatbot/dbt_runner.py docs generate --target prod
```

`docs generate` produces `orders_chatbot/target/manifest.json`, which the FastAPI backend loads at runtime (`schema_context.py`) to ground Text-to-SQL prompts and pass `GET /health`. Render regenerates this artifact during its build.

## Layer Architecture

Custom schema names are written verbatim via `macros/generate_schema_name.sql` (no `marts_` prefix).

| Layer / Schema | Materialization | Models | Tests |
| --- | --- | --- | --- |
| `raw` (source) | Source tables | `customers`, `orders`, `order_items`, `products` | `sources.yml` freshness (`30h`/`72h` on daily tables; run in CI & `daily_ingest.yml`; `raw.products` excluded) |
| `staging` | Views | `stg_customers`, `stg_products`, `stg_orders`, `stg_order_items` (`DISTINCT ON` latest state) | 44 |
| `core` | Tables | `core_dim_customers` (aliased `core.dim_customers`), `dim_products`, `dim_date` (`2023-01-01`–`2028-12-31`), `fct_orders`, `fct_order_items` | 53 |
| `marts` | Tables | `obt_orders` (line-item grain), `dim_customers` (customer grain incl. zero-order) | 53 |
| `metrics` | Views | `kpi_summary`, `monthly_orders`, `revenue_by_category`, `revenue_by_segment_region` + `semantic_models.yml` (3 semantic models, 9 metrics) | — |
| `tests/` | Singular assertions | `assert_fct_orders_total_matches_items`, `assert_marts_reconcile`, `assert_obt_first_item_flag_matches_orders` | 3 |

**Total dbt data tests:** `153`.

**Governed column exclusion:** `dim_products` holds `unit_cost` and `supplier`, which are intentionally omitted from `marts.obt_orders` and `marts.dim_customers` (the only tables exposed to Text-to-SQL) so out-of-scope cost/margin/supplier questions return clean refusals.

## Packages, Macros & Seeds

- **Package:** `dbt-labs/dbt_utils` (locked at `1.4.1` in `package-lock.yml`).
- **Macros:** `generate_int_sk.sql` (60-bit bigint surrogate keys via MD5 hash) and `generate_schema_name.sql`.
- **Seeds (`seeds/`):** `raw_customers.csv` (500), `raw_products.csv` (9), `raw_orders.csv` (2,500), `raw_order_items.csv` (7,407) — used by `ingestion/backfill.py` (note: `backfill.py` reads `raw_products.csv` for ID mapping only and does not load `raw.products`).
- `analyses/` and `snapshots/` currently contain `.gitkeep` only; no dbt `tags` are configured.
