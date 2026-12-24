"""Run dbt against Supabase Postgres using the single SUPABASE_DB_URL env var.

Usage:
  .venv/bin/python orders_chatbot/dbt_runner.py deps
  .venv/bin/python orders_chatbot/dbt_runner.py run --target prod
  .venv/bin/python orders_chatbot/dbt_runner.py test --target prod
  .venv/bin/python orders_chatbot/dbt_runner.py docs generate --target prod
"""
from __future__ import annotations

import os
from pathlib import Path
import subprocess
import sys
from urllib.parse import unquote, urlsplit

from dotenv import load_dotenv

DBT_DIR = Path(__file__).resolve().parent
REPO_ROOT = DBT_DIR.parent


def build_dbt_env() -> dict[str, str]:
    load_dotenv(REPO_ROOT / ".env", interpolate=False)
    db_url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not db_url:
        raise RuntimeError(
            "SUPABASE_DB_URL is not set. Add your Supabase Session pooler URI to .env or env."
        )

    parsed = urlsplit(db_url)
    env = os.environ.copy()
    env["DBT_PROFILES_DIR"] = str(DBT_DIR)
    env["DBT_PG_HOST"] = parsed.hostname or ""
    env["DBT_PG_PORT"] = str(parsed.port or 5432)
    env["DBT_PG_USER"] = unquote(parsed.username or "")
    env["DBT_PG_PASSWORD"] = unquote(parsed.password or "")
    env["DBT_PG_DBNAME"] = (parsed.path or "/postgres").lstrip("/") or "postgres"
    return env


def main() -> int:
    if len(sys.argv) < 2:
        print("Usage: python orders_chatbot/dbt_runner.py <dbt args...>", file=sys.stderr)
        return 2

    env = build_dbt_env()
    dbt_bin = str(Path(sys.executable).parent / "dbt")
    if not Path(dbt_bin).exists():
        dbt_bin = "dbt"

    proc = subprocess.run([dbt_bin, *sys.argv[1:]], cwd=DBT_DIR, env=env)
    return proc.returncode


if __name__ == "__main__":
    raise SystemExit(main())
