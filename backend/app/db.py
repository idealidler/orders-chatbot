"""Read-only, sandboxed DuckDB execution layer.

Defense-in-depth guarantees:
1. Opened with `read_only=True` (storage-engine write block).
2. Opened with `enable_external_access=False` (blocks filesystem/network I/O).
3. Bounded by a wall-clock query timeout via `con.interrupt()`.
4. Fetches `max_rows + 1` to report truncation explicitly instead of
   silently dropping rows.
5. Normalizes Decimal/date/datetime values into JSON-safe Python primitives
   in one place so downstream logic and serialization stay consistent.
"""
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
import math
import threading

import duckdb

from .config import settings


@dataclass(frozen=True)
class QueryResult:
    rows: list[dict]
    truncated: bool


def _connect_readonly() -> duckdb.DuckDBPyConnection:
    return duckdb.connect(
        str(settings.duckdb_path),
        read_only=True,
        config={"enable_external_access": False},
    )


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
    timeout = (
        settings.query_timeout_seconds
        if timeout_seconds is None
        else timeout_seconds
    )

    con = _connect_readonly()
    timer = threading.Timer(timeout, con.interrupt)
    timer.daemon = True
    timer.start()
    try:
        cursor = con.execute(sql)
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
        timer.cancel()
        con.close()


def get_date_coverage() -> str:
    """Return actual min/max order_date for grounding date-range questions."""
    try:
        result = run_query(
            "SELECT MIN(order_date) AS min_date, MAX(order_date) AS max_date FROM obt_orders",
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
    if not settings.duckdb_path.exists():
        return False, "DuckDB database file not found."
    try:
        result = run_query(
            "SELECT COUNT(*) AS obt_rows FROM obt_orders",
            max_rows=1,
            timeout_seconds=2.0,
        )
        if not result.rows:
            return False, "obt_orders returned no rows."
        return True, None
    except Exception as exc:
        return False, str(exc)
