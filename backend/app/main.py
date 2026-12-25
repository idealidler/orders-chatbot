"""FastAPI backend: natural-language question (+ compact conversation history) ->
rate limit & cache check -> grounded LLM SQL -> AST-allowlisted validation ->
sandboxed read-only PostgreSQL execution (with one bounded repair retry) ->
verified natural-language answer -> structured telemetry."""
import logging
import time
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from .config import settings
from .db import DBError, check_db_ready, fetch_dashboard_metrics, run_query
from .guards import QueryCache, SlidingWindowRateLimiter
from .llm import (
    MAX_HISTORY_TURNS,
    generate_natural_language_answer,
    generate_sql,
    repair_sql,
)
from .schema_context import check_manifest_ready
from .sql_guard import UnsafeSQLError, validate_select_only
from .telemetry import record_query

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Orders Chatbot API")

rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_requests,
    window_seconds=settings.rate_limit_window_seconds,
)
metrics_rate_limiter = SlidingWindowRateLimiter(
    max_requests=max(settings.rate_limit_requests * 4, 120),
    window_seconds=settings.rate_limit_window_seconds,
)
query_cache = QueryCache(
    max_entries=settings.cache_max_entries,
    ttl_seconds=settings.cache_ttl_seconds,
)
metrics_cache = QueryCache(
    max_entries=128,
    ttl_seconds=45,
)

logger.info(
    "API initialized: model=%s reasoning=%s origins=%s",
    settings.openai_model,
    settings.openai_reasoning_effort,
    list(settings.cors_origins),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins),
    # Support Vercel preview deployments as well as explicitly configured
    # production/custom-domain origins.
    allow_origin_regex=(
        r"https://([a-zA-Z0-9-]+\.)?vercel\.app$"
        r"|http://localhost(:\d+)?$"
        r"|http://127\.0\.0\.1(:\d+)?$"
    ),
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    db_ok, db_error = check_db_ready()
    manifest_ok, manifest_error = check_manifest_ready()
    if db_ok and manifest_ok:
        return {
            "status": "ok",
            "database": "ok",
            "manifest": "ok",
            "model": settings.openai_model,
        }

    logger.error("Health check degraded: db=%s manifest=%s", db_error, manifest_error)
    return JSONResponse(
        status_code=503,
        content={
            "status": "degraded",
            "database": "ok" if db_ok else "error",
            "manifest": "ok" if manifest_ok else "error",
        },
    )


def _parse_str_list(values: list[str] | None) -> list[str]:
    if not values:
        return []
    items: list[str] = []
    for raw in values:
        for part in raw.split(","):
            cleaned = part.strip()
            if cleaned:
                items.append(cleaned)
    return sorted(set(items))


def _parse_int_list(values: list[str] | None) -> list[int]:
    parsed: list[int] = []
    for token in _parse_str_list(values):
        try:
            parsed.append(int(token))
        except ValueError:
            raise HTTPException(
                status_code=422,
                detail=f"Invalid year filter value: {token!r}.",
            )
    return sorted(set(parsed))


@app.get("/metrics")
def get_metrics(
    http_request: Request,
    year: list[str] | None = Query(default=None),
    segment: list[str] | None = Query(default=None),
    region: list[str] | None = Query(default=None),
    category: list[str] | None = Query(default=None),
):
    allowed, retry_after = metrics_rate_limiter.allow(_client_ip(http_request))
    if not allowed:
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a moment and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    clean_years = _parse_int_list(year)
    clean_segments = _parse_str_list(segment)
    clean_regions = _parse_str_list(region)
    clean_categories = _parse_str_list(category)
    cache_key = (
        f"metrics|{','.join(map(str, clean_years))}"
        f"|{','.join(clean_segments)}"
        f"|{','.join(clean_regions)}"
        f"|{','.join(clean_categories)}"
    )
    cached = metrics_cache.get(cache_key)
    if cached is not None:
        return cached

    try:
        payload = fetch_dashboard_metrics(
            years=clean_years or None,
            segments=clean_segments or None,
            regions=clean_regions or None,
            categories=clean_categories or None,
        )
    except Exception:
        logger.exception("Failed to fetch dashboard metrics")
        raise HTTPException(
            status_code=500,
            detail="Could not load live metrics from Supabase Postgres.",
        )

    metrics_cache.set(cache_key, payload)
    return payload


class HistoryTurn(BaseModel):
    question: str = Field(..., min_length=1, max_length=500)
    sql: str = Field(..., min_length=1, max_length=4000)

    @field_validator("question", "sql")
    @classmethod
    def strip_text(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("History turn fields cannot be blank.")
        return stripped


class QuestionRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=500)
    history: list[HistoryTurn] = Field(default_factory=list, max_length=MAX_HISTORY_TURNS)
    bypass_cache: bool = False

    @field_validator("question")
    @classmethod
    def strip_question(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Question cannot be blank.")
        return stripped


def _client_ip(http_request: Request) -> str:
    forwarded = http_request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",", 1)[0].strip()
    return http_request.client.host if http_request.client else "unknown"


def _parse_cannot_answer(llm_output: str) -> dict | None:
    if llm_output.startswith("CANNOT_ANSWER"):
        reason = llm_output.split(":", 1)[1].strip() if ":" in llm_output else ""
        return {"status": "cannot_answer", "reason": reason}
    return None


@app.post("/query")
def query(request: QuestionRequest, http_request: Request):
    start = time.perf_counter()
    query_id = str(uuid4())

    allowed, retry_after = rate_limiter.allow(_client_ip(http_request))
    if not allowed:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        record_query(
            query_id=query_id,
            question=request.question,
            status="rate_limited",
            latency_ms=elapsed_ms,
            error_type="rate_limit",
        )
        raise HTTPException(
            status_code=429,
            detail="Too many requests. Please wait a moment and try again.",
            headers={"Retry-After": str(retry_after)},
        )

    history_payload = [turn.model_dump() for turn in request.history]
    cache_key = query_cache.build_key(
        model=settings.openai_model,
        reasoning_effort=settings.openai_reasoning_effort,
        question=request.question,
        history=history_payload,
    )

    if not request.bypass_cache:
        cached_payload = query_cache.get(cache_key)
        if cached_payload is not None:
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            record_query(
                query_id=query_id,
                question=request.question,
                status=cached_payload["status"],
                sql=cached_payload.get("sql"),
                row_count=len(cached_payload.get("rows", [])) if cached_payload["status"] == "ok" else None,
                truncated=bool(cached_payload.get("truncated", False)),
                cached=True,
                visualization=cached_payload.get("visualization"),
                latency_ms=elapsed_ms,
            )
            return {**cached_payload, "query_id": query_id, "cached": True}

    try:
        llm_output = generate_sql(request.question, history=history_payload)
    except Exception:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        record_query(
            query_id=query_id,
            question=request.question,
            status="error",
            latency_ms=elapsed_ms,
            error_type="llm_error",
        )
        logger.exception("LLM SQL generation failed for question %r", request.question)
        raise HTTPException(
            status_code=502,
            detail="The backend could not contact the language model. Please try again.",
        )

    refusal = _parse_cannot_answer(llm_output)
    if refusal is not None:
        query_cache.set(cache_key, refusal)
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        record_query(
            query_id=query_id,
            question=request.question,
            status="cannot_answer",
            latency_ms=elapsed_ms,
        )
        return {**refusal, "query_id": query_id, "cached": False}

    safe_sql = ""
    result = None
    repaired = False
    last_db_error: Exception | None = None

    for attempt in range(settings.max_sql_retries + 1):
        try:
            safe_sql = validate_select_only(llm_output)
            result = run_query(safe_sql)
            break
        except UnsafeSQLError as exc:
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            record_query(
                query_id=query_id,
                question=request.question,
                status="blocked",
                sql=llm_output,
                repaired=repaired,
                latency_ms=elapsed_ms,
                error_type="unsafe_sql",
            )
            logger.warning(
                "Blocked unsafe SQL from LLM (attempt %d): %s (%s)",
                attempt + 1,
                llm_output,
                exc,
            )
            raise HTTPException(
                status_code=500,
                detail="Something went wrong generating a safe query. Please try rephrasing your question.",
            )
        except DBError as exc:
            last_db_error = exc
            logger.warning(
                "PostgreSQL error on attempt %d for SQL %r: %s",
                attempt + 1,
                safe_sql,
                exc,
            )
            if attempt >= settings.max_sql_retries:
                break
            repaired = True
            try:
                llm_output = repair_sql(
                    request.question,
                    safe_sql,
                    str(exc),
                    history=history_payload,
                )
            except Exception:
                logger.exception(
                    "LLM SQL repair failed for question %r", request.question
                )
                break
            refusal = _parse_cannot_answer(llm_output)
            if refusal is not None:
                elapsed_ms = int((time.perf_counter() - start) * 1000)
                record_query(
                    query_id=query_id,
                    question=request.question,
                    status="cannot_answer",
                    repaired=True,
                    latency_ms=elapsed_ms,
                )
                return {**refusal, "query_id": query_id, "cached": False}
        except Exception:
            elapsed_ms = int((time.perf_counter() - start) * 1000)
            record_query(
                query_id=query_id,
                question=request.question,
                status="error",
                sql=safe_sql,
                repaired=repaired,
                latency_ms=elapsed_ms,
                error_type="execution_error",
            )
            logger.exception("Unexpected error executing query")
            raise HTTPException(
                status_code=500,
                detail="Something went wrong running your query. Please try again.",
            )

    if result is None:
        elapsed_ms = int((time.perf_counter() - start) * 1000)
        record_query(
            query_id=query_id,
            question=request.question,
            status="error",
            sql=safe_sql,
            repaired=repaired,
            latency_ms=elapsed_ms,
            error_type="db_error",
        )
        logger.error("Query execution failed after retries: %s", last_db_error)
        raise HTTPException(
            status_code=500,
            detail="I couldn't run a valid query for that question. Please try rephrasing it.",
        )

    try:
        answer, preferred_view, visualization = generate_natural_language_answer(
            request.question,
            safe_sql,
            result.rows,
            truncated=result.truncated,
        )
    except Exception:
        logger.exception("Unable to generate natural-language answer")
        answer = (
            f"The query returned {len(result.rows)} rows (capped at limit). See the table view for the results."
            if result.truncated
            else "The query completed successfully. See the table view for the results."
        )
        preferred_view = "table"
        visualization = "table"

    response_payload = {
        "status": "ok",
        "answer": answer,
        "preferred_view": preferred_view,
        "visualization": visualization,
        "sql": safe_sql,
        "rows": result.rows,
        "truncated": result.truncated,
    }
    query_cache.set(cache_key, response_payload)

    elapsed_ms = int((time.perf_counter() - start) * 1000)
    record_query(
        query_id=query_id,
        question=request.question,
        status="ok",
        sql=safe_sql,
        row_count=len(result.rows),
        truncated=result.truncated,
        repaired=repaired,
        visualization=visualization,
        latency_ms=elapsed_ms,
    )
    return {**response_payload, "query_id": query_id, "cached": False}
