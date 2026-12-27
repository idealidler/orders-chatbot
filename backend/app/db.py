"""Read-only, sandboxed Supabase Postgres execution layer.

Defense-in-depth guarantees:
1. Every query runs inside a `SET TRANSACTION READ ONLY` transaction.
2. `SET LOCAL search_path = marts` restricts unqualified lookups to marts.
3. Bounded by a server-side `statement_timeout` (and client connect_timeout).
4. Fetches `max_rows + 1` to report truncation explicitly instead of
   silently dropping rows.
5. Normalizes Decimal/date/datetime values into JSON-safe Python primitives
   in one place so downstream logic and serialization stay consistent.
"""
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
import math
from urllib.parse import unquote, urlsplit

import psycopg

from .config import settings

DBError = psycopg.Error


@dataclass(frozen=True)
class QueryResult:
    rows: list[dict]
    truncated: bool


def _connect_readonly(*, timeout_seconds: float | None = None) -> psycopg.Connection:
    if not settings.supabase_db_url:
        raise RuntimeError("SUPABASE_DB_URL is not configured.")

    parsed = urlsplit(settings.supabase_db_url)
    timeout = (
        settings.query_timeout_seconds
        if timeout_seconds is None
        else timeout_seconds
    )
    timeout_ms = max(100, int(timeout * 1000))

    con = psycopg.connect(
        host=parsed.hostname,
        port=parsed.port or 5432,
        dbname=(parsed.path or "/postgres").lstrip("/") or "postgres",
        user=unquote(parsed.username or ""),
        password=unquote(parsed.password or ""),
        sslmode="require",
        connect_timeout=max(2, int(math.ceil(timeout))),
        autocommit=False,
    )
    try:
        with con.cursor() as cur:
            cur.execute("SET TRANSACTION READ ONLY")
            cur.execute("SET LOCAL search_path = marts")
            cur.execute(f"SET LOCAL statement_timeout = {timeout_ms}")
    except Exception:
        con.close()
        raise
    return con


def _normalize_value(value: object) -> object:
    if isinstance(value, Decimal):
        if not value.is_finite():
            return None
        as_float = float(value)
        return int(value) if value == value.to_integral_value() else as_float
    if isinstance(value, float) and not math.isfinite(value):
        return None
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return value


def run_query(
    sql: str,
    *,
    max_rows: int | None = None,
    timeout_seconds: float | None = None,
) -> QueryResult:
    """Execute a pre-validated read-only SQL query and return normalized rows."""
    row_limit = settings.max_rows if max_rows is None else max_rows
    con = _connect_readonly(timeout_seconds=timeout_seconds)
    try:
        with con.cursor() as cursor:
            cursor.execute(sql)
            if cursor.description is None:
                return QueryResult(rows=[], truncated=False)
            columns = [desc[0] for desc in cursor.description]
            raw_rows = cursor.fetchmany(row_limit + 1)
            truncated = len(raw_rows) > row_limit
            if truncated:
                raw_rows = raw_rows[:row_limit]
            rows = [
                {col: _normalize_value(val) for col, val in zip(columns, row)}
                for row in raw_rows
            ]
            return QueryResult(rows=rows, truncated=truncated)
    finally:
        try:
            con.rollback()
        except Exception:
            pass
        con.close()


def get_date_coverage() -> str:
    """Return actual min/max order_date for grounding date-range questions."""
    try:
        result = run_query(
            "SELECT MIN(order_date) AS min_date, MAX(order_date) AS max_date FROM marts.obt_orders",
            max_rows=1,
        )
    except Exception:
        return (
            "Order-date coverage: unavailable. "
            "Do not infer whether a date has data before querying."
        )

    if not result.rows:
        return "Order-date coverage: no dates available."

    min_date = result.rows[0].get("min_date")
    max_date = result.rows[0].get("max_date")
    if not min_date or not max_date:
        return "Order-date coverage: no dates available."
    return f"Order-date coverage: {min_date} through {max_date}."


def check_db_ready() -> tuple[bool, str | None]:
    """Quick readiness probe for /health."""
    if not settings.supabase_db_url:
        return False, "SUPABASE_DB_URL is not configured."
    try:
        result = run_query(
            "SELECT COUNT(*) AS obt_rows FROM marts.obt_orders",
            max_rows=1,
            timeout_seconds=3.0,
        )
        if not result.rows:
            return False, "marts.obt_orders returned no rows."
        return True, None
    except Exception as exc:
        return False, str(exc)


def _rows_from_cursor(cursor) -> list[dict]:
    columns = [desc[0] for desc in cursor.description]
    return [
        {col: _normalize_value(val) for col, val in zip(columns, row)}
        for row in cursor.fetchall()
    ]


def _build_where(
    *,
    years: list[int] | None = None,
    segments: list[str] | None = None,
    regions: list[str] | None = None,
    categories: list[str] | None = None,
    date_col: str = "o.order_date",
    categories_via_exists: bool = False,
) -> tuple[str, list[object]]:
    """Build a parameterized WHERE clause using `= ANY(%s)` array filters."""
    conds: list[str] = []
    params: list[object] = []
    if segments:
        conds.append("c.segment = ANY(%s)")
        params.append(segments)
    if regions:
        conds.append("c.region = ANY(%s)")
        params.append(regions)
    if years:
        conds.append(f"EXTRACT(YEAR FROM {date_col})::int = ANY(%s)")
        params.append(years)
    if categories:
        if categories_via_exists:
            conds.append(
                "EXISTS ("
                "SELECT 1 FROM core.fct_order_items fi_cat "
                "JOIN core.dim_products p_cat ON fi_cat.product_id = p_cat.product_id "
                "WHERE fi_cat.order_id = o.order_id AND p_cat.category = ANY(%s)"
                ")"
            )
        else:
            conds.append("p.category = ANY(%s)")
        params.append(categories)
    where_sql = f"WHERE {' AND '.join(conds)}" if conds else ""
    return where_sql, params


def _build_order_slice_cte(
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
    categories: list[str],
    include_segment_region: bool = False,
) -> tuple[str, list[object]]:
    """Build a per-order CTE with `slice_revenue` and `slice_units`.

    When `categories` is empty, LEFT JOINs `core.fct_order_items` from
    `core.fct_orders` so hypothetical zero-item orders are preserved.
    When `categories` is set, INNER JOINs matching items and products so
    revenue, units, and order counts reflect only those categories.
    """
    where_sql, where_params = _build_where(
        years=years,
        segments=segments,
        regions=regions,
        date_col="o.order_date",
    )
    if categories:
        item_join = (
            "JOIN core.fct_order_items i ON i.order_id = o.order_id\n"
            "        JOIN core.dim_products p ON p.product_id = i.product_id "
            "AND p.category = ANY(%s)"
        )
        params: list[object] = [categories, *where_params]
    else:
        item_join = "LEFT JOIN core.fct_order_items i ON i.order_id = o.order_id"
        params = where_params

    sr_select = "\n            c.segment,\n            c.region," if include_segment_region else ""
    group_by = "1, 2, 3, 4, 5, 6" if include_segment_region else "1, 2, 3, 4"
    cte = f"""order_slice AS (
        SELECT
            o.order_id,
            o.customer_id,
            o.order_status,
            o.order_date,{sr_select}
            COALESCE(SUM(i.line_item_revenue), 0) AS slice_revenue,
            COALESCE(SUM(i.quantity), 0) AS slice_units
        FROM core.fct_orders o
        JOIN core.dim_customers c ON o.customer_id = c.customer_id
        {item_join}
        {where_sql}
        GROUP BY {group_by}
    )"""
    return cte, params


def _fetch_options_and_timestamp(cur) -> tuple[dict, object]:
    """Fetch unfiltered dropdown filter options and latest successful ingestion time."""
    cur.execute(
        "SELECT DISTINCT EXTRACT(YEAR FROM order_date)::int AS y "
        "FROM core.fct_orders ORDER BY y DESC"
    )
    years = [row[0] for row in cur.fetchall()]

    cur.execute("SELECT DISTINCT segment FROM core.dim_customers ORDER BY segment")
    segments = [row[0] for row in cur.fetchall()]

    cur.execute("SELECT DISTINCT region FROM core.dim_customers ORDER BY region")
    regions = [row[0] for row in cur.fetchall()]

    cur.execute("SELECT DISTINCT category FROM core.dim_products ORDER BY category")
    categories = [row[0] for row in cur.fetchall()]

    cur.execute(
        "SELECT MAX(finished_at) FROM raw.ingestion_runs WHERE status = 'success'"
    )
    last_ingested_at = _normalize_value(cur.fetchone()[0])

    options = {
        "years": years,
        "segments": segments,
        "regions": regions,
        "categories": categories,
    }
    return options, last_ingested_at


def _fetch_data_profile(cur) -> dict:
    """Fetch always-unfiltered dataset profile and global peak single-day volume."""
    cur.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM core.fct_order_items) AS total_line_items,
            (SELECT COUNT(*) FROM core.fct_orders) AS total_orders,
            (SELECT COUNT(*) FROM core.dim_customers) AS total_customers,
            (SELECT COUNT(*) FROM core.dim_products WHERE is_active) AS total_products,
            (
                SELECT COUNT(*) FROM core.dim_customers c
                WHERE NOT EXISTS (
                    SELECT 1 FROM core.fct_orders o WHERE o.customer_id = c.customer_id
                )
            ) AS zero_order_customers,
            (SELECT MIN(order_date) FROM core.fct_orders) AS min_order_date,
            (SELECT MAX(order_date) FROM core.fct_orders) AS max_order_date
        """
    )
    profile = _rows_from_cursor(cur)[0]

    cur.execute(
        """
        SELECT order_date, COUNT(*) AS order_count
        FROM core.fct_orders
        GROUP BY order_date
        ORDER BY order_count DESC, order_date DESC
        LIMIT 1
        """
    )
    peak = cur.fetchone()
    profile["peak_day_date"] = _normalize_value(peak[0]) if peak else None
    profile["peak_day_orders"] = _normalize_value(peak[1]) if peak else 0
    return profile


def _fetch_kpi(
    cur,
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
    categories: list[str],
) -> dict:
    """Fetch single-row executive KPI summary for the active filter slice."""
    slice_cte, slice_params = _build_order_slice_cte(
        years=years,
        segments=segments,
        regions=regions,
        categories=categories,
    )
    cust_where, cust_params = _build_where(segments=segments, regions=regions)
    cur.execute(
        f"""
        WITH {slice_cte},
        cust_total AS (
            SELECT COUNT(*) AS total_customers
            FROM core.dim_customers c
            {cust_where}
        )
        SELECT
            CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Completed'), 0) AS numeric(14, 2)) AS total_revenue,
            CAST(COALESCE(SUM(slice_revenue), 0) AS numeric(14, 2)) AS gross_revenue,
            CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Returned'), 0) AS numeric(14, 2)) AS returned_revenue,
            CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Cancelled'), 0) AS numeric(14, 2)) AS cancelled_revenue,
            CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Processing'), 0) AS numeric(14, 2)) AS processing_revenue,
            COUNT(*) AS total_orders,
            COUNT(*) FILTER (WHERE order_status = 'Completed') AS completed_orders,
            COUNT(*) FILTER (WHERE order_status = 'Cancelled') AS cancelled_orders,
            COUNT(*) FILTER (WHERE order_status = 'Returned') AS returned_orders,
            COUNT(*) FILTER (WHERE order_status = 'Processing') AS processing_orders,
            CAST(
                COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Completed'), 0)
                / NULLIF(COUNT(*) FILTER (WHERE order_status = 'Completed'), 0)
                AS numeric(12, 2)
            ) AS average_order_value,
            CAST(
                (COUNT(*) FILTER (WHERE order_status IN ('Cancelled', 'Returned'))) * 100.0
                / NULLIF(COUNT(*), 0)
                AS numeric(6, 2)
            ) AS cancel_return_rate_pct,
            COALESCE(SUM(slice_units) FILTER (WHERE order_status = 'Completed'), 0) AS units_sold,
            (SELECT total_customers FROM cust_total) AS total_customers,
            COUNT(DISTINCT customer_id) AS active_customers,
            (SELECT total_customers FROM cust_total) - COUNT(DISTINCT customer_id) AS zero_order_customers,
            MIN(order_date) AS min_order_date,
            MAX(order_date) AS max_order_date
        FROM order_slice
        """,
        [*slice_params, *cust_params],
    )
    rows = _rows_from_cursor(cur)
    return rows[0] if rows else {}


def _fetch_monthly(
    cur,
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
    categories: list[str],
) -> list[dict]:
    """Fetch monthly order & revenue trend series for the active filter slice."""
    slice_cte, slice_params = _build_order_slice_cte(
        years=years,
        segments=segments,
        regions=regions,
        categories=categories,
    )
    cur.execute(
        f"""
        WITH {slice_cte}
        SELECT
            DATE_TRUNC('month', order_date)::date AS order_month,
            CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Completed'), 0) AS numeric(14, 2)) AS total_revenue,
            CAST(COALESCE(SUM(slice_revenue), 0) AS numeric(14, 2)) AS gross_revenue,
            COUNT(*) AS total_orders,
            COUNT(*) FILTER (WHERE order_status = 'Completed') AS completed_orders,
            COUNT(*) FILTER (WHERE order_status = 'Cancelled') AS cancelled_orders,
            COUNT(*) FILTER (WHERE order_status = 'Returned') AS returned_orders,
            COUNT(*) FILTER (WHERE order_status = 'Processing') AS processing_orders,
            CAST(
                COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Completed'), 0)
                / NULLIF(COUNT(*) FILTER (WHERE order_status = 'Completed'), 0)
                AS numeric(12, 2)
            ) AS average_order_value,
            CAST(
                (COUNT(*) FILTER (WHERE order_status IN ('Cancelled', 'Returned'))) * 100.0
                / NULLIF(COUNT(*), 0)
                AS numeric(6, 2)
            ) AS cancel_return_rate_pct
        FROM order_slice
        GROUP BY 1
        ORDER BY 1
        """,
        slice_params,
    )
    return _rows_from_cursor(cur)


def _fetch_by_category(
    cur,
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
) -> list[dict]:
    """Fetch category breakdown filtered by year/segment/region (omits category)."""
    where_sql, params = _build_where(
        years=years,
        segments=segments,
        regions=regions,
        date_col="i.order_date",
    )
    cur.execute(
        f"""
        WITH by_category AS (
            SELECT
                p.category,
                CAST(COALESCE(SUM(i.line_item_revenue) FILTER (WHERE i.order_status = 'Completed'), 0) AS numeric(14, 2)) AS total_revenue,
                CAST(COALESCE(SUM(i.line_item_revenue), 0) AS numeric(14, 2)) AS gross_revenue,
                COUNT(DISTINCT i.order_id) FILTER (WHERE i.order_status = 'Completed') AS completed_orders,
                COALESCE(SUM(i.quantity) FILTER (WHERE i.order_status = 'Completed'), 0) AS units_sold
            FROM core.fct_order_items i
            JOIN core.dim_customers c ON i.customer_id = c.customer_id
            JOIN core.dim_products p ON i.product_id = p.product_id
            {where_sql}
            GROUP BY 1
        )
        SELECT
            category,
            total_revenue,
            gross_revenue,
            completed_orders,
            units_sold,
            CAST(
                total_revenue * 100.0 / NULLIF(SUM(total_revenue) OVER (), 0)
                AS numeric(6, 2)
            ) AS revenue_share_pct
        FROM by_category
        ORDER BY total_revenue DESC
        """,
        params,
    )
    return _rows_from_cursor(cur)


def _fetch_by_segment_region(
    cur,
    *,
    years: list[int],
    categories: list[str],
) -> list[dict]:
    """Fetch full Segment x Region matrix filtered by year/category (omits segment/region)."""
    slice_cte, slice_params = _build_order_slice_cte(
        years=years,
        segments=[],
        regions=[],
        categories=categories,
        include_segment_region=True,
    )
    cur.execute(
        f"""
        WITH customer_counts AS (
            SELECT segment, region, COUNT(*) AS total_customers
            FROM core.dim_customers
            GROUP BY 1, 2
        ),
        {slice_cte},
        order_metrics AS (
            SELECT
                segment,
                region,
                CAST(COALESCE(SUM(slice_revenue) FILTER (WHERE order_status = 'Completed'), 0) AS numeric(14, 2)) AS total_revenue,
                CAST(COALESCE(SUM(slice_revenue), 0) AS numeric(14, 2)) AS gross_revenue,
                COUNT(*) AS total_orders,
                COUNT(*) FILTER (WHERE order_status = 'Completed') AS completed_orders,
                COUNT(DISTINCT customer_id) AS active_customers
            FROM order_slice
            GROUP BY 1, 2
        )
        SELECT
            cc.segment,
            cc.region,
            COALESCE(om.total_revenue, 0) AS total_revenue,
            COALESCE(om.gross_revenue, 0) AS gross_revenue,
            COALESCE(om.total_orders, 0) AS total_orders,
            COALESCE(om.completed_orders, 0) AS completed_orders,
            CAST(
                COALESCE(om.total_revenue, 0) / NULLIF(COALESCE(om.completed_orders, 0), 0)
                AS numeric(12, 2)
            ) AS average_order_value,
            cc.total_customers,
            COALESCE(om.active_customers, 0) AS active_customers
        FROM customer_counts cc
        LEFT JOIN order_metrics om
            ON cc.segment = om.segment AND cc.region = om.region
        ORDER BY cc.segment, cc.region
        """,
        slice_params,
    )
    return _rows_from_cursor(cur)


def _fetch_by_product(
    cur,
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
    categories: list[str],
) -> list[dict]:
    """Fetch product-level ledger for the active filter slice (excludes cost/supplier)."""
    where_sql, params = _build_where(
        years=years,
        segments=segments,
        regions=regions,
        categories=categories,
        date_col="i.order_date",
    )
    cur.execute(
        f"""
        WITH product_stats AS (
            SELECT
                p.product_name,
                p.category,
                p.list_price,
                CAST(COALESCE(SUM(i.line_item_revenue) FILTER (WHERE i.order_status = 'Completed'), 0) AS numeric(14, 2)) AS total_revenue,
                CAST(COALESCE(SUM(i.line_item_revenue), 0) AS numeric(14, 2)) AS gross_revenue,
                CAST(COALESCE(SUM(i.line_item_revenue) FILTER (WHERE i.order_status = 'Returned'), 0) AS numeric(14, 2)) AS returned_revenue,
                CAST(COALESCE(SUM(i.line_item_revenue) FILTER (WHERE i.order_status = 'Cancelled'), 0) AS numeric(14, 2)) AS cancelled_revenue,
                COUNT(DISTINCT i.order_id) FILTER (WHERE i.order_status = 'Completed') AS completed_orders,
                COALESCE(SUM(i.quantity) FILTER (WHERE i.order_status = 'Completed'), 0) AS units_sold
            FROM core.fct_order_items i
            JOIN core.dim_customers c ON i.customer_id = c.customer_id
            JOIN core.dim_products p ON i.product_id = p.product_id
            {where_sql}
            GROUP BY 1, 2, 3
        )
        SELECT
            product_name,
            category,
            list_price,
            total_revenue,
            gross_revenue,
            returned_revenue,
            cancelled_revenue,
            completed_orders,
            units_sold,
            CAST(total_revenue * 100.0 / NULLIF(SUM(total_revenue) OVER (), 0) AS numeric(6, 2)) AS revenue_share_pct,
            CAST(units_sold * 100.0 / NULLIF(SUM(units_sold) OVER (), 0) AS numeric(6, 2)) AS unit_share_pct
        FROM product_stats
        ORDER BY total_revenue DESC, product_name ASC
        """,
        params,
    )
    return _rows_from_cursor(cur)


def _fetch_peak_day(
    cur,
    *,
    years: list[int],
    segments: list[str],
    regions: list[str],
    categories: list[str],
) -> tuple[object, object]:
    """Fetch peak single-day order volume for the active filter slice."""
    where_sql, params = _build_where(
        years=years,
        segments=segments,
        regions=regions,
        categories=categories,
        date_col="o.order_date",
        categories_via_exists=True,
    )
    cur.execute(
        f"""
        SELECT o.order_date, COUNT(*) AS order_count
        FROM core.fct_orders o
        JOIN core.dim_customers c ON o.customer_id = c.customer_id
        {where_sql}
        GROUP BY o.order_date
        ORDER BY order_count DESC, o.order_date DESC
        LIMIT 1
        """,
        params,
    )
    peak = cur.fetchone()
    if not peak:
        return None, 0
    return _normalize_value(peak[0]), _normalize_value(peak[1])


def fetch_dashboard_metrics(
    *,
    years: list[int] | None = None,
    segments: list[str] | None = None,
    regions: list[str] | None = None,
    categories: list[str] | None = None,
) -> dict:
    """Fetch live KPIs and chart series from Supabase Postgres.

    Queries `core.*` directly (plus `raw.ingestion_runs` for `last_ingested_at`)
    and applies strictly parameterized `= ANY(%s)` array filters using the
    single business definition: total_revenue = Completed orders ONLY.
    """
    clean_years = sorted(set(years)) if years else []
    clean_segments = sorted(set(s for s in segments if s)) if segments else []
    clean_regions = sorted(set(r for r in regions if r)) if regions else []
    clean_categories = sorted(set(c for c in categories if c)) if categories else []
    unfiltered = (
        not clean_years
        and not clean_segments
        and not clean_regions
        and not clean_categories
    )

    con = _connect_readonly(timeout_seconds=5.0)
    try:
        with con.cursor() as cur:
            options, last_ingested_at = _fetch_options_and_timestamp(cur)
            profile = _fetch_data_profile(cur)
            kpi = _fetch_kpi(
                cur,
                years=clean_years,
                segments=clean_segments,
                regions=clean_regions,
                categories=clean_categories,
            )
            monthly = _fetch_monthly(
                cur,
                years=clean_years,
                segments=clean_segments,
                regions=clean_regions,
                categories=clean_categories,
            )
            by_category = _fetch_by_category(
                cur,
                years=clean_years,
                segments=clean_segments,
                regions=clean_regions,
            )
            by_segment_region = _fetch_by_segment_region(
                cur,
                years=clean_years,
                categories=clean_categories,
            )
            by_product = _fetch_by_product(
                cur,
                years=clean_years,
                segments=clean_segments,
                regions=clean_regions,
                categories=clean_categories,
            )

            if unfiltered:
                profile["slice_peak_day_date"] = profile["peak_day_date"]
                profile["slice_peak_day_orders"] = profile["peak_day_orders"]
            else:
                peak_date, peak_orders = _fetch_peak_day(
                    cur,
                    years=clean_years,
                    segments=clean_segments,
                    regions=clean_regions,
                    categories=clean_categories,
                )
                profile["slice_peak_day_date"] = peak_date
                profile["slice_peak_day_orders"] = peak_orders

            return {
                "kpi": kpi,
                "monthly": monthly,
                "by_category": by_category,
                "by_segment_region": by_segment_region,
                "by_product": by_product,
                "data_profile": profile,
                "filters": {
                    "years": clean_years,
                    "segments": clean_segments,
                    "regions": clean_regions,
                    "categories": clean_categories,
                },
                "options": options,
                "last_ingested_at": last_ingested_at,
                "definition_note": "Total revenue includes Completed orders only.",
            }
    finally:
        try:
            con.rollback()
        except Exception:
            pass
        con.close()
