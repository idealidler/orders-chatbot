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
