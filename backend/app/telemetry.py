"""Lightweight structured query logging and SQLite persistence for query
telemetry. Stored separately from the read-only PostgreSQL warehouse so analytical
query execution remains structurally read-only. All failures are logged and
swallowed so telemetry can never break user-facing /query responses."""
from datetime import datetime, timezone
import json
import logging
import sqlite3
import threading

from .config import settings

logger = logging.getLogger(__name__)

_init_lock = threading.Lock()
_initialized_path: str | None = None

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS queries (
    query_id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    question TEXT NOT NULL,
    model TEXT NOT NULL,
    reasoning_effort TEXT,
    status TEXT NOT NULL,
    sql TEXT,
    row_count INTEGER,
    truncated INTEGER NOT NULL DEFAULT 0,
    repaired INTEGER NOT NULL DEFAULT 0,
    cached INTEGER NOT NULL DEFAULT 0,
    visualization TEXT,
    latency_ms INTEGER NOT NULL,
    error_type TEXT
);

CREATE INDEX IF NOT EXISTS idx_queries_created_at ON queries (created_at);
"""


def _connect() -> sqlite3.Connection:
    global _initialized_path
    db_path = settings.telemetry_db_path
    db_path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(str(db_path), timeout=5.0)
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA busy_timeout=3000")
    key = str(db_path)
    if _initialized_path != key:
        with _init_lock:
            if _initialized_path != key:
                con.executescript(_SCHEMA_SQL)
                _initialized_path = key
    return con


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def record_query(
    *,
    query_id: str,
    question: str,
    status: str,
    latency_ms: int,
    sql: str | None = None,
    row_count: int | None = None,
    truncated: bool = False,
    repaired: bool = False,
    cached: bool = False,
    visualization: str | None = None,
    error_type: str | None = None,
) -> None:
    """Emit a structured JSON log line and persist query telemetry."""
    created_at = _utc_now()
    event = {
        "event": "query",
        "query_id": query_id,
        "status": status,
        "model": settings.openai_model,
        "reasoning_effort": settings.openai_reasoning_effort,
        "row_count": row_count,
        "truncated": truncated,
        "repaired": repaired,
        "cached": cached,
        "visualization": visualization,
        "latency_ms": latency_ms,
        "error_type": error_type,
    }
    logger.info(json.dumps(event))

    try:
        con = _connect()
        try:
            con.execute(
                """
                INSERT OR REPLACE INTO queries (
                    query_id, created_at, question, model, reasoning_effort,
                    status, sql, row_count, truncated, repaired, cached,
                    visualization, latency_ms, error_type
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    query_id,
                    created_at,
                    question,
                    settings.openai_model,
                    settings.openai_reasoning_effort,
                    status,
                    sql,
                    row_count,
                    int(truncated),
                    int(repaired),
                    int(cached),
                    visualization,
                    latency_ms,
                    error_type,
                ),
            )
            con.commit()
        finally:
            con.close()
    except Exception:
        logger.exception("Failed to persist query telemetry for %s", query_id)
