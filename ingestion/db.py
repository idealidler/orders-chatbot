"""Shared Postgres connection and audit-run helpers for raw ingestion."""
from __future__ import annotations

from contextlib import contextmanager
from datetime import date
import os
from pathlib import Path
from typing import Iterator
import uuid

from dotenv import load_dotenv
import psycopg

REPO_ROOT = Path(__file__).resolve().parents[1]
load_dotenv(REPO_ROOT / ".env")


def get_db_url() -> str:
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not url:
        raise RuntimeError(
            "SUPABASE_DB_URL is not set. Add your Supabase Session pooler URI to .env."
        )
    return url


def connect() -> psycopg.Connection:
    return psycopg.connect(get_db_url(), autocommit=False)


def has_successful_run(conn: psycopg.Connection, source_name: str, run_date: date) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            """
            select 1
            from raw.ingestion_runs
            where source_name = %s
              and run_date = %s
              and status = 'success'
            limit 1
            """,
            (source_name, run_date),
        )
        return cur.fetchone() is not None


@contextmanager
def track_run(
    conn: psycopg.Connection,
    source_name: str,
    run_date: date,
) -> Iterator[tuple[uuid.UUID, dict[str, int]]]:
    """Create a running audit row, commit on success, or mark failed on error."""
    batch_id = uuid.uuid4()
    counts = {"customers": 0, "orders": 0, "order_items": 0}

    with conn.cursor() as cur:
        cur.execute(
            """
            insert into raw.ingestion_runs (batch_id, source_name, run_date, status)
            values (%s, %s, %s, 'running')
            """,
            (batch_id, source_name, run_date),
        )
    conn.commit()

    try:
        yield batch_id, counts
        with conn.cursor() as cur:
            cur.execute(
                """
                update raw.ingestion_runs
                set finished_at = now(),
                    status = 'success',
                    rows_customers = %s,
                    rows_orders = %s,
                    rows_order_items = %s
                where batch_id = %s
                """,
                (counts["customers"], counts["orders"], counts["order_items"], batch_id),
            )
        conn.commit()
    except Exception as exc:
        conn.rollback()
        with conn.cursor() as cur:
            cur.execute(
                """
                update raw.ingestion_runs
                set finished_at = now(),
                    status = 'failed',
                    error_message = %s
                where batch_id = %s
                """,
                (str(exc)[:1000], batch_id),
            )
        conn.commit()
        raise


def main() -> None:
    """Quick connectivity check without exposing credentials."""
    with connect() as conn:
        with conn.cursor() as cur:
            cur.execute("select current_database(), current_user, version()")
            db, user, version = cur.fetchone()
            cur.execute(
                """
                select table_name
                from information_schema.tables
                where table_schema = 'raw'
                order by table_name
                """
            )
            tables = [row[0] for row in cur.fetchall()]
    print(f"Connected OK -> db={db}, user={user}")
    print(f"Postgres: {version.splitlines()[0]}")
    print(f"raw tables: {tables}")


if __name__ == "__main__":
    main()
