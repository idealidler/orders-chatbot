"""Centralized application configuration loaded once from environment/.env."""
from dataclasses import dataclass
import os
from pathlib import Path

from dotenv import load_dotenv

# Load .env before reading any environment variables so every module
# (including db.py and schema_context.py) sees consistent settings
# regardless of import order.
REPO_ROOT = Path(__file__).resolve().parents[2]
load_dotenv(REPO_ROOT / ".env", interpolate=False)

DEFAULT_ORIGINS = "http://localhost:5173"
DEFAULT_MODEL = "gpt-6-luna"
DEFAULT_REASONING_EFFORT = "medium"
ALLOWED_TABLES: frozenset[str] = frozenset({"obt_orders", "dim_customers"})
ALLOWED_SCHEMAS: frozenset[str] = frozenset({"marts"})


def _parse_origins(raw: str) -> tuple[str, ...]:
    return tuple(
        origin.strip().rstrip("/")
        for origin in raw.split(",")
        if origin.strip()
    )


def _parse_optional_str(raw: str | None, default: str | None = None) -> str | None:
    if raw is None:
        return default
    cleaned = raw.strip().lower()
    if not cleaned or cleaned == "none":
        return None
    return cleaned


@dataclass(frozen=True)
class Settings:
    openai_api_key: str | None
    openai_model: str
    openai_reasoning_effort: str | None
    supabase_db_url: str | None
    manifest_path: Path
    telemetry_db_path: Path
    cors_origins: tuple[str, ...]
    max_rows: int = 1000
    max_llm_rows: int = 50
    query_timeout_seconds: float = 5.0
    llm_timeout_seconds: float = 45.0
    max_sql_retries: int = 1
    rate_limit_requests: int = 30
    rate_limit_window_seconds: int = 60
    cache_ttl_seconds: int = 300
    cache_max_entries: int = 256


def load_settings() -> Settings:
    raw_origins = (
        os.environ.get("CORS_ORIGINS")
        or os.environ.get("CORS_ORIGIN")
        or DEFAULT_ORIGINS
    )
    raw_db_url = os.environ.get("SUPABASE_DB_URL", "").strip() or None
    return Settings(
        openai_api_key=os.environ.get("OPENAI_API_KEY"),
        openai_model=os.environ.get("OPENAI_MODEL", DEFAULT_MODEL).strip() or DEFAULT_MODEL,
        openai_reasoning_effort=_parse_optional_str(
            os.environ.get("OPENAI_REASONING_EFFORT"),
            default=DEFAULT_REASONING_EFFORT,
        ),
        supabase_db_url=raw_db_url,
        manifest_path=Path(
            os.environ.get(
                "DBT_MANIFEST_PATH",
                str(REPO_ROOT / "orders_chatbot" / "target" / "manifest.json"),
            )
        ),
        telemetry_db_path=Path(
            os.environ.get(
                "TELEMETRY_DB_PATH",
                str(REPO_ROOT / "backend" / "data" / "telemetry.db"),
            )
        ),
        cors_origins=_parse_origins(raw_origins),
        rate_limit_requests=int(os.environ.get("RATE_LIMIT_REQUESTS", "30")),
        rate_limit_window_seconds=int(os.environ.get("RATE_LIMIT_WINDOW_SECONDS", "60")),
        cache_ttl_seconds=int(os.environ.get("CACHE_TTL_SECONDS", "300")),
        cache_max_entries=int(os.environ.get("CACHE_MAX_ENTRIES", "256")),
    )


settings = load_settings()
