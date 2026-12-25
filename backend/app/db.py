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


def fetch_dashboard_metrics(
    *,
    years: list[int] | None = None,
    segments: list[str] | None = None,
    regions: list[str] | None = None,
    categories: list[str] | None = None,
) -> dict:
    """Fetch live semantic KPIs and chart series from Supabase Postgres.

    When unfiltered, reads directly from the dbt `metrics.*` views.
    When filtered, applies strictly parameterized `= ANY(%s)` array filters over
    `core.*` using the exact same business definition:
    total_revenue = Completed orders ONLY.
    """
    clean_years = sorted(set(years)) if years else []
    clean_segments = sorted(set(s for s in segments if s)) if segments else []
    clean_regions = sorted(set(r for r in regions if r)) if regions else []
    clean_categories = sorted(set(c for c in categories if c)) if categories else []

    con = _connect_readonly(timeout_seconds=5.0)
    try:
        with con.cursor() as cur:
            # Available filter dimensions & latest ingestion timestamp
            cur.execute(
                "SELECT DISTINCT EXTRACT(YEAR FROM order_date)::int AS y "
                "FROM core.fct_orders ORDER BY y DESC"
            )
            available_years = [row[0] for row in cur.fetchall()]

            cur.execute("SELECT DISTINCT segment FROM core.dim_customers ORDER BY segment")
            available_segments = [row[0] for row in cur.fetchall()]

            cur.execute("SELECT DISTINCT region FROM core.dim_customers ORDER BY region")
            available_regions = [row[0] for row in cur.fetchall()]

            cur.execute("SELECT DISTINCT category FROM core.dim_products ORDER BY category")
            available_categories = [row[0] for row in cur.fetchall()]

            cur.execute(
                "SELECT MAX(finished_at) FROM raw.ingestion_runs WHERE status = 'success'"
            )
            last_ingested_raw = cur.fetchone()[0]
            last_ingested_at = _normalize_value(last_ingested_raw)

            # Dataset-wide factual profile (always unfiltered so schema & empty state stay live)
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
            profile_row = _rows_from_cursor(cur)[0]
            cur.execute(
                """
                SELECT order_date, COUNT(*) AS order_count
                FROM core.fct_orders
                GROUP BY order_date
                ORDER BY order_count DESC, order_date DESC
                LIMIT 1
                """
            )
            peak_global = cur.fetchone()
            profile_row["peak_day_date"] = _normalize_value(peak_global[0]) if peak_global else None
            profile_row["peak_day_orders"] = _normalize_value(peak_global[1]) if peak_global else 0

            unfiltered = (
                not clean_years
                and not clean_segments
                and not clean_regions
                and not clean_categories
            )
            if unfiltered:
                cur.execute("SELECT * FROM metrics.kpi_summary")
                kpi_rows = _rows_from_cursor(cur)
                kpi = kpi_rows[0] if kpi_rows else {}

                cur.execute(
                    "SELECT CAST(COALESCE(SUM(order_total_amount) "
                    "FILTER (WHERE order_status = 'Processing'), 0) AS numeric(14, 2)) "
                    "FROM core.fct_orders"
                )
                kpi["processing_revenue"] = _normalize_value(cur.fetchone()[0])

                cur.execute("SELECT * FROM metrics.monthly_orders ORDER BY order_month")
                monthly = _rows_from_cursor(cur)

                cur.execute("SELECT * FROM metrics.revenue_by_category ORDER BY total_revenue DESC")
                by_category = _rows_from_cursor(cur)

                cur.execute(
                    "SELECT * FROM metrics.revenue_by_segment_region "
                    "ORDER BY segment, region"
                )
                by_segment_region = _rows_from_cursor(cur)

                cur.execute(
                    """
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
                        JOIN core.dim_products p ON i.product_id = p.product_id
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
                    """
                )
                by_product = _rows_from_cursor(cur)
                slice_peak_day_date = profile_row["peak_day_date"]
                slice_peak_day_orders = profile_row["peak_day_orders"]
            else:
                # Build parameterized predicates for multi-select filtered views
                cust_conds: list[str] = []
                cust_params: list[object] = []
                if clean_segments:
                    cust_conds.append("c.segment = ANY(%s)")
                    cust_params.append(clean_segments)
                if clean_regions:
                    cust_conds.append("c.region = ANY(%s)")
                    cust_params.append(clean_regions)

                order_conds = list(cust_conds)
                order_params = list(cust_params)
                if clean_years:
                    order_conds.append("EXTRACT(YEAR FROM o.order_date)::int = ANY(%s)")
                    order_params.append(clean_years)
                if clean_categories:
                    order_conds.append(
                        "EXISTS ("
                        "SELECT 1 FROM core.fct_order_items fi_cat "
                        "JOIN core.dim_products p_cat ON fi_cat.product_id = p_cat.product_id "
                        "WHERE fi_cat.order_id = o.order_id AND p_cat.category = ANY(%s)"
                        ")"
                    )
                    order_params.append(clean_categories)

                item_conds = list(cust_conds)
                item_params = list(cust_params)
                if clean_years:
                    item_conds.append("EXTRACT(YEAR FROM i.order_date)::int = ANY(%s)")
                    item_params.append(clean_years)
                if clean_categories:
                    item_conds.append("p.category = ANY(%s)")
                    item_params.append(clean_categories)

                cust_where = f"WHERE {' AND '.join(cust_conds)}" if cust_conds else ""
                order_where = f"WHERE {' AND '.join(order_conds)}" if order_conds else ""
                item_where = f"WHERE {' AND '.join(item_conds)}" if item_conds else ""

                # KPI summary (when categories are filtered, revenue/units reflect matching category items)
                if clean_categories:
                    cur.execute(
                        f"""
                        WITH filtered_items AS (
                            SELECT i.*, c.segment, c.region, p.category
                            FROM core.fct_order_items i
                            JOIN core.dim_customers c ON i.customer_id = c.customer_id
                            JOIN core.dim_products p ON i.product_id = p.product_id
                            {item_where}
                        ),
                        order_slice AS (
                            SELECT
                                order_id,
                                customer_id,
                                order_status,
                                order_date,
                                SUM(line_item_revenue) AS slice_revenue,
                                SUM(quantity) AS slice_units
                            FROM filtered_items
                            GROUP BY 1, 2, 3, 4
                        ),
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
                        [*item_params, *cust_params],
                    )
                else:
                    cur.execute(
                        f"""
                        WITH filtered_orders AS (
                            SELECT o.*
                            FROM core.fct_orders o
                            JOIN core.dim_customers c ON o.customer_id = c.customer_id
                            {order_where}
                        ),
                        item_units AS (
                            SELECT COALESCE(SUM(i.quantity) FILTER (WHERE i.order_status = 'Completed'), 0) AS units_sold
                            FROM core.fct_order_items i
                            JOIN filtered_orders fo ON i.order_id = fo.order_id
                        ),
                        cust_total AS (
                            SELECT COUNT(*) AS total_customers
                            FROM core.dim_customers c
                            {cust_where}
                        )
                        SELECT
                            CAST(COALESCE(SUM(order_total_amount) FILTER (WHERE is_completed_order), 0) AS numeric(14, 2)) AS total_revenue,
                            CAST(COALESCE(SUM(order_total_amount), 0) AS numeric(14, 2)) AS gross_revenue,
                            CAST(COALESCE(SUM(order_total_amount) FILTER (WHERE order_status = 'Returned'), 0) AS numeric(14, 2)) AS returned_revenue,
                            CAST(COALESCE(SUM(order_total_amount) FILTER (WHERE order_status = 'Cancelled'), 0) AS numeric(14, 2)) AS cancelled_revenue,
                            CAST(COALESCE(SUM(order_total_amount) FILTER (WHERE order_status = 'Processing'), 0) AS numeric(14, 2)) AS processing_revenue,
                            COUNT(*) AS total_orders,
                            COUNT(*) FILTER (WHERE order_status = 'Completed') AS completed_orders,
                            COUNT(*) FILTER (WHERE order_status = 'Cancelled') AS cancelled_orders,
                            COUNT(*) FILTER (WHERE order_status = 'Returned') AS returned_orders,
                            COUNT(*) FILTER (WHERE order_status = 'Processing') AS processing_orders,
                            CAST(
                                COALESCE(SUM(order_total_amount) FILTER (WHERE is_completed_order), 0)
                                / NULLIF(COUNT(*) FILTER (WHERE order_status = 'Completed'), 0)
                                AS numeric(12, 2)
                            ) AS average_order_value,
                            CAST(
                                (COUNT(*) FILTER (WHERE order_status IN ('Cancelled', 'Returned'))) * 100.0
                                / NULLIF(COUNT(*), 0)
                                AS numeric(6, 2)
                            ) AS cancel_return_rate_pct,
                            (SELECT units_sold FROM item_units) AS units_sold,
                            (SELECT total_customers FROM cust_total) AS total_customers,
                            COUNT(DISTINCT customer_id) AS active_customers,
                            (SELECT total_customers FROM cust_total) - COUNT(DISTINCT customer_id) AS zero_order_customers,
                            MIN(order_date) AS min_order_date,
                            MAX(order_date) AS max_order_date
                        FROM filtered_orders
                        """,
                        [*order_params, *cust_params],
                    )
                kpi_rows = _rows_from_cursor(cur)
                kpi = kpi_rows[0] if kpi_rows else {}

                # Monthly series
                if clean_categories:
                    cur.execute(
                        f"""
                        WITH filtered_items AS (
                            SELECT i.*
                            FROM core.fct_order_items i
                            JOIN core.dim_customers c ON i.customer_id = c.customer_id
                            JOIN core.dim_products p ON i.product_id = p.product_id
                            {item_where}
                        ),
                        order_slice AS (
                            SELECT
                                order_id,
                                DATE_TRUNC('month', order_date)::date AS order_month,
                                order_status,
                                SUM(line_item_revenue) AS slice_revenue
                            FROM filtered_items
                            GROUP BY 1, 2, 3
                        )
                        SELECT
                            order_month,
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
                        item_params,
                    )
                else:
                    cur.execute(
                        f"""
                        SELECT
                            DATE_TRUNC('month', o.order_date)::date AS order_month,
                            CAST(COALESCE(SUM(o.order_total_amount) FILTER (WHERE o.is_completed_order), 0) AS numeric(14, 2)) AS total_revenue,
                            CAST(COALESCE(SUM(o.order_total_amount), 0) AS numeric(14, 2)) AS gross_revenue,
                            COUNT(*) AS total_orders,
                            COUNT(*) FILTER (WHERE o.order_status = 'Completed') AS completed_orders,
                            COUNT(*) FILTER (WHERE o.order_status = 'Cancelled') AS cancelled_orders,
                            COUNT(*) FILTER (WHERE o.order_status = 'Returned') AS returned_orders,
                            COUNT(*) FILTER (WHERE o.order_status = 'Processing') AS processing_orders,
                            CAST(
                                COALESCE(SUM(o.order_total_amount) FILTER (WHERE o.is_completed_order), 0)
                                / NULLIF(COUNT(*) FILTER (WHERE o.order_status = 'Completed'), 0)
                                AS numeric(12, 2)
                            ) AS average_order_value,
                            CAST(
                                (COUNT(*) FILTER (WHERE o.order_status IN ('Cancelled', 'Returned'))) * 100.0
                                / NULLIF(COUNT(*), 0)
                                AS numeric(6, 2)
                            ) AS cancel_return_rate_pct
                        FROM core.fct_orders o
                        JOIN core.dim_customers c ON o.customer_id = c.customer_id
                        {order_where}
                        GROUP BY 1
                        ORDER BY 1
                        """,
                        order_params,
                    )
                monthly = _rows_from_cursor(cur)

                # Category breakdown (filter by year/segment/region so category multi-select stays contextual)
                cat_conds = list(cust_conds)
                cat_params = list(cust_params)
                if clean_years:
                    cat_conds.append("EXTRACT(YEAR FROM i.order_date)::int = ANY(%s)")
                    cat_params.append(clean_years)
                cat_where = f"WHERE {' AND '.join(cat_conds)}" if cat_conds else ""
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
                        {cat_where}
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
                    cat_params,
                )
                by_category = _rows_from_cursor(cur)

                # Segment x Region heatmap (keep full matrix for current years + categories so clicking cells works naturally)
                sr_conds: list[str] = []
                sr_params: list[object] = []
                if clean_years:
                    sr_conds.append("EXTRACT(YEAR FROM o.order_date)::int = ANY(%s)")
                    sr_params.append(clean_years)
                if clean_categories:
                    sr_where_items = "AND p.category = ANY(%s)"
                    sr_item_params: list[object] = [clean_categories]
                else:
                    sr_where_items = ""
                    sr_item_params = []

                if clean_categories:
                    cur.execute(
                        f"""
                        WITH customer_counts AS (
                            SELECT segment, region, COUNT(*) AS total_customers
                            FROM core.dim_customers
                            GROUP BY 1, 2
                        ),
                        order_slice AS (
                            SELECT
                                i.order_id,
                                c.segment,
                                c.region,
                                i.customer_id,
                                i.order_status,
                                SUM(i.line_item_revenue) AS slice_revenue
                            FROM core.fct_order_items i
                            JOIN core.dim_customers c ON i.customer_id = c.customer_id
                            JOIN core.dim_products p ON i.product_id = p.product_id
                            WHERE TRUE
                            {' AND ' + ' AND '.join(c_expr.replace('o.order_date', 'i.order_date') for c_expr in sr_conds) if sr_conds else ''}
                            {sr_where_items}
                            GROUP BY 1, 2, 3, 4, 5
                        ),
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
                        [*sr_params, *sr_item_params],
                    )
                else:
                    sr_where = f"WHERE {' AND '.join(sr_conds)}" if sr_conds else ""
                    cur.execute(
                        f"""
                        WITH customer_counts AS (
                            SELECT segment, region, COUNT(*) AS total_customers
                            FROM core.dim_customers
                            GROUP BY 1, 2
                        ),
                        order_metrics AS (
                            SELECT
                                c.segment,
                                c.region,
                                CAST(COALESCE(SUM(o.order_total_amount) FILTER (WHERE o.is_completed_order), 0) AS numeric(14, 2)) AS total_revenue,
                                CAST(COALESCE(SUM(o.order_total_amount), 0) AS numeric(14, 2)) AS gross_revenue,
                                COUNT(*) AS total_orders,
                                COUNT(*) FILTER (WHERE o.order_status = 'Completed') AS completed_orders,
                                COUNT(DISTINCT o.customer_id) AS active_customers
                            FROM core.fct_orders o
                            JOIN core.dim_customers c ON o.customer_id = c.customer_id
                            {sr_where}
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
                        sr_params,
                    )
                by_segment_region = _rows_from_cursor(cur)

                # Product-level hardware ledger (respects all active filters, excludes cost/supplier)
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
                        {item_where}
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
                    item_params,
                )
                by_product = _rows_from_cursor(cur)

                # Peak single-day volume in the active slice (for factual anomaly annotations)
                cur.execute(
                    f"""
                    SELECT o.order_date, COUNT(*) AS order_count
                    FROM core.fct_orders o
                    JOIN core.dim_customers c ON o.customer_id = c.customer_id
                    {order_where}
                    GROUP BY o.order_date
                    ORDER BY order_count DESC, o.order_date DESC
                    LIMIT 1
                    """,
                    order_params,
                )
                peak_slice = cur.fetchone()
                slice_peak_day_date = _normalize_value(peak_slice[0]) if peak_slice else None
                slice_peak_day_orders = _normalize_value(peak_slice[1]) if peak_slice else 0

            profile_row["slice_peak_day_date"] = slice_peak_day_date
            profile_row["slice_peak_day_orders"] = slice_peak_day_orders

            return {
                "kpi": kpi,
                "monthly": monthly,
                "by_category": by_category,
                "by_segment_region": by_segment_region,
                "by_product": by_product,
                "data_profile": profile_row,
                "filters": {
                    "years": clean_years,
                    "segments": clean_segments,
                    "regions": clean_regions,
                    "categories": clean_categories,
                },
                "options": {
                    "years": available_years,
                    "segments": available_segments,
                    "regions": available_regions,
                    "categories": available_categories,
                },
                "last_ingested_at": last_ingested_at,
                "definition_note": "Total revenue includes Completed orders only.",
            }
    finally:
        try:
            con.rollback()
        except Exception:
            pass
        con.close()
