"""LLM orchestration for text-to-SQL generation, multi-turn follow-ups,
bounded SQL repair, and verified natural-language answer synthesis."""
from decimal import Decimal
from functools import lru_cache
import json
import re
from typing import Any, Literal, Sequence

from openai import OpenAI
from pydantic import BaseModel, Field

from .config import settings
from .schema_context import load_schema_context

SYSTEM_PROMPT_TEMPLATE = """\
You are a SQL analytics assistant for an e-commerce database running on PostgreSQL (Supabase).

You may only query the tables described below (single table per query whenever
possible — do not join `obt_orders` and `dim_customers` unless strictly required):

{schema_context}

Table selection rules:
- Use `obt_orders` for ALL revenue, order count, AOV, product, category,
  order status, regional/segment sales, and ANY question that filters or
  groups by order date, year, month, quarter, or time period.
- Use `dim_customers` ONLY for total registered customer counts (some customers
  have zero orders and do not appear in `obt_orders`), customer signup trends
  by `signup_date`, customers who have never placed an order
  (`has_placed_order = false`), and all-time lifetime customer summaries with
  NO order-date filter.
- CRITICAL: `dim_customers` stores ALL-TIME lifetime revenue/orders only. NEVER
  use `dim_customers` with `first_order_date` or `last_order_date` to calculate
  revenue or orders for a year, month, or date range — always use `obt_orders`
  filtering `order_date`.

Business metric rules:
- Order count on `obt_orders`: NEVER use `COUNT(*)`. Always use
  `COUNT(DISTINCT order_id)` (or `SUM(CASE WHEN order_line_number = 1 THEN 1 ELSE 0 END)`).
- Conditional order counts & rates on `obt_orders` (e.g. "% of orders cancelled
  or returned", "share of completed orders"): BOTH numerator and denominator
  MUST be at order grain. ALWAYS write
  `COUNT(DISTINCT CASE WHEN <condition> THEN order_id END)` (or
  `SUM(CASE WHEN order_line_number = 1 AND <condition> THEN 1 ELSE 0 END)`).
  NEVER write `SUM(CASE WHEN <condition> THEN 1 ELSE 0 END)` for order counts —
  that counts line items and overcounts by ~3x!
- DEFAULT REVENUE RULE (CRITICAL): When the user asks about "revenue" (or
  "sales", "top categories by revenue", "monthly revenue", "YoY revenue",
  "revenue by segment/region") WITHOUT specifying an order status, ALWAYS
  filter `is_completed_order = true` on `obt_orders` (or use `completed_revenue`
  on `dim_customers`).
  - Only include all order statuses when the user explicitly asks for "gross"
    revenue, "all statuses", "total including cancelled/returned/processing",
    or breaks metrics down by `order_status`.
  - When the user asks for a specific status (e.g. "returned revenue" or
    "cancelled orders"), filter to that `order_status`.
- Average Order Value (AOV) on `obt_orders`: ALWAYS compute as
  `SUM(line_item_revenue) / NULLIF(COUNT(DISTINCT order_id), 0)`, never
  `AVG(line_item_revenue)`. Default to `is_completed_order = true` when status
  is unspecified.
- Rates/percentages: guard divisions with `NULLIF(denominator, 0)` and multiply
  by `100.0` (floating point, not integer division).

Date rules:
- On `obt_orders`, `order_date` is the primary analytics date column. Treat every
  order, revenue, year, month, or time-trend reference as `order_date`.
- On `dim_customers`, use `signup_date` for customer signup/cohort trends and
  `first_order_date` / `last_order_date` for order recency.
- For a specific calendar year YYYY, filter half-open intervals:
  `order_date >= DATE 'YYYY-01-01' AND order_date < DATE 'YYYY+1-01-01'`.
- For year-over-year analysis, group by `EXTRACT(YEAR FROM order_date)` and
  order chronologically.
- Do not refuse merely because a requested year or date might have no rows —
  generate valid SQL and let PostgreSQL return the result.

Follow-up & conversation rules:
- Prior turns (user questions + previously executed SQL) may be provided.
- If the new question is a follow-up (e.g. "now for 2025", "break that down by
  region", "only Enterprise", "chart that", "what about gross?"), modify or
  extend the most recent SQL query while preserving its existing filters and
  metric definition unless the user asks to change them.
- If the new question is standalone and unrelated to prior turns, ignore prior
  filters and answer it fresh.

Safety & format rules:
- Generate exactly one read-only PostgreSQL query (SELECT, optionally with CTEs or
  UNION/INTERSECT/EXCEPT). Never generate DDL, DML, COPY, or system/catalog
  functions.
- Only reference columns listed above. Never invent columns.
- If the question requires data not present in the tables (for example, cost,
  profit margin, discounts, shipping, or supplier information), respond with:
  CANNOT_ANSWER: <brief reason naming the missing data>
- Return only the raw SQL (or the CANNOT_ANSWER line), with no markdown code
  fences and no explanation.
"""

REPAIR_PROMPT_TEMPLATE = """\
The previous PostgreSQL query failed with an error. Fix the query so it answers
the user's question accurately using only the allowlisted tables and columns.
Return only the corrected raw SQL (or CANNOT_ANSWER: <reason>), with no
markdown code fences and no explanation.

User question: {question}
Failed SQL: {failed_sql}
PostgreSQL error: {error_message}
"""

_CHART_REQUEST_RE = re.compile(
    r"\b(chart|graph|plot|visuali[sz]e|visuali[sz]ation|trend line|bar chart)\b",
    re.IGNORECASE,
)
_DONUT_REQUEST_RE = re.compile(
    r"\b(donut|pie|share|proportion|percentage breakdown|mix)\b",
    re.IGNORECASE,
)
_CURRENCY_KEY_RE = re.compile(
    r"revenue|price|amount|cost|sales|aov|order_value|lifetime_value|\bltv\b",
    re.IGNORECASE,
)
_DIMENSION_KEY_RE = re.compile(
    r"(^|_)(year|month|day|quarter|id|num|number)$",
    re.IGNORECASE,
)
_OTHER_STATUS_RE = re.compile(
    r"'(cancelled|returned|processing)'",
    re.IGNORECASE,
)
_COMPLETED_SQL_RE = re.compile(
    r"\bis_completed_order\b|\bcompleted_revenue\b|'completed'",
    re.IGNORECASE,
)

MAX_HISTORY_TURNS = 4


class AnswerPayload(BaseModel):
    answer: str = Field(..., min_length=1)
    preferred_view: Literal["summary", "table", "chart"] = "summary"
    visualization: Literal["kpi", "chart", "donut", "table"] = "kpi"


@lru_cache(maxsize=1)
def _client() -> OpenAI:
    if not settings.openai_api_key:
        raise RuntimeError("OPENAI_API_KEY is not set. Add it to your .env file.")
    return OpenAI(
        api_key=settings.openai_api_key,
        timeout=settings.llm_timeout_seconds,
        max_retries=1,
    )


def _completion_kwargs(*, json_mode: bool = False) -> dict[str, Any]:
    """Build Chat Completions kwargs compatible with reasoning and standard models.

    Reasoning models (such as gpt-6-luna) accept `reasoning_effort` and reject
    `temperature=0`, so temperature is only sent when reasoning is disabled.
    """
    kwargs: dict[str, Any] = {"model": settings.openai_model}
    if settings.openai_reasoning_effort:
        kwargs["reasoning_effort"] = settings.openai_reasoning_effort
    else:
        kwargs["temperature"] = 0
    if json_mode:
        kwargs["response_format"] = {"type": "json_object"}
    return kwargs


def _system_prompt() -> str:
    return SYSTEM_PROMPT_TEMPLATE.format(schema_context=load_schema_context())


def _is_number(value: object) -> bool:
    return isinstance(value, (int, float, Decimal)) and not isinstance(value, bool)


def _build_messages(
    question: str,
    history: Sequence[dict[str, str]] | None = None,
    *,
    final_user_content: str | None = None,
) -> list[dict[str, str]]:
    messages: list[dict[str, str]] = [{"role": "system", "content": _system_prompt()}]
    if history:
        for turn in list(history)[-MAX_HISTORY_TURNS:]:
            q = (turn.get("question") or "").strip()
            s = (turn.get("sql") or "").strip()
            if q and s:
                messages.append({"role": "user", "content": q})
                messages.append({"role": "assistant", "content": s})
    messages.append({"role": "user", "content": final_user_content or question})
    return messages


_MARKDOWN_TABLE_LINE_RE = re.compile(r"^\s*\|.*\|\s*$")
_MARKDOWN_TABLE_SEP_RE = re.compile(r"^\s*\|[\s:\-|]+\|\s*$")


def strip_markdown_tables(text: str) -> str:
    """Remove raw Markdown pipe tables from prose answers — the UI already
    renders structured data as an interactive chart or sortable table."""
    lines = text.splitlines()
    kept: list[str] = []
    i = 0
    while i < len(lines):
        # Detect a table header row followed by a separator row (`| --- | --- |`).
        if (
            i + 1 < len(lines)
            and _MARKDOWN_TABLE_LINE_RE.match(lines[i])
            and _MARKDOWN_TABLE_SEP_RE.match(lines[i + 1])
        ):
            i += 2
            while i < len(lines) and _MARKDOWN_TABLE_LINE_RE.match(lines[i]):
                i += 1
            continue
        # Also drop stray single-line pipe tables when an LLM flattens newlines.
        stripped = lines[i].strip()
        if "|---" in stripped or "| ---" in stripped:
            before_pipe = stripped.split("|", 1)[0].strip()
            if before_pipe:
                kept.append(before_pipe)
            i += 1
            continue
        kept.append(lines[i])
        i += 1
    return "\n".join(line for line in kept if line.strip()).strip()


def ensure_status_disclosure(answer: str, sql: str) -> str:
    """Deterministically append Completed-orders scope when SQL filters exclusively
    to Completed orders/revenue and the prose answer omitted the disclosure."""
    if not answer or not sql:
        return answer
    if "completed" in answer.lower():
        return answer
    if not _COMPLETED_SQL_RE.search(sql):
        return answer
    # Avoid mislabeling multi-status comparisons or breakdowns by order_status.
    if _OTHER_STATUS_RE.search(sql) or "group by order_status" in sql.lower():
        return answer
    suffix = " *(Completed orders only.)*" if answer.endswith((".", "!", ":")) else " *(Completed orders only.)*"
    return f"{answer.rstrip()}{suffix}"


def generate_sql(
    question: str,
    history: Sequence[dict[str, str]] | None = None,
) -> str:
    """Generate raw PostgreSQL SQL (or a 'CANNOT_ANSWER: ...' line)."""
    response = _client().chat.completions.create(
        **_completion_kwargs(),
        messages=_build_messages(question, history),
    )
    content = response.choices[0].message.content
    if not content:
        return "CANNOT_ANSWER: The model returned an empty response."
    return content.strip()


def repair_sql(
    question: str,
    failed_sql: str,
    error_message: str,
    history: Sequence[dict[str, str]] | None = None,
) -> str:
    """Ask the LLM once to fix a SQL query that failed in PostgreSQL."""
    repair_prompt = REPAIR_PROMPT_TEMPLATE.format(
        question=question,
        failed_sql=failed_sql,
        error_message=error_message,
    )
    response = _client().chat.completions.create(
        **_completion_kwargs(),
        messages=_build_messages(question, history, final_user_content=repair_prompt),
    )
    content = response.choices[0].message.content
    if not content:
        return "CANNOT_ANSWER: The model could not repair the query."
    return content.strip()


def generate_natural_language_answer(
    question: str,
    sql: str,
    rows: list[dict],
    *,
    truncated: bool = False,
) -> tuple[str, str, str]:
    """Explain verified SQL results and choose a safe presentation mode."""
    truncation_note = (
        f"Note: the result was capped at the first {len(rows)} rows; mention this clearly so the user knows the full set is larger."
        if truncated
        else "All matching rows are included (unless more than 50 preview rows exist)."
    )
    prompt = f"""\
You are an analytics answer writer.
Answer the user's question using ONLY the verified SQL result below.
Return a JSON object with exactly these keys:
{{"answer": "concise Markdown answer", "preferred_view": "summary", "visualization": "kpi"}}

Presentation rules:
- `visualization`: one of `kpi`, `chart`, `donut`, or `table`.
- `preferred_view`: one of `summary`, `chart`, or `table`.
- Use `kpi` + `summary` only for a single-row aggregate metric or fact.
- Use `table` + `table` for detailed row-level records or multi-column lists.
- Use `donut` + `chart` for categorical part-to-whole breakdowns with 2 to 6
  non-negative categories (e.g. share by segment, category, region, or status).
- Use `chart` + `chart` for trends, rankings, comparisons, and grouped metrics.
- Whenever `visualization` is `chart` or `donut`, `preferred_view` MUST be `chart`.
- If the user explicitly asks for a chart/graph/plot/visualization and there are
  at least 2 rows with a numeric column, choose `chart` (or `donut` if asked for
  a pie/donut/share).

Writing rules:
- Write 1–2 concise sentences with **bold** for the key takeaway figure(s). Do not use em dashes.
- NEVER include Markdown tables (`| col | col |`), raw pipe syntax, or full
  row-by-row dumps in `answer` — the UI already displays the chart and
  interactive table right below. Just summarize the headline insight (e.g.
  total, leader, peak, or key change).
- ALWAYS explicitly disclose the order-status scope whenever reporting revenue,
  AOV, or order counts — e.g. "(Completed orders only)" when SQL filters
  `is_completed_order = true`, `order_status = 'Completed'`, or aggregates
  `completed_revenue`, or "(across all order statuses)" when no status filter
  is applied.
- If there are no rows, clearly state that no matching records were found.
- Never invent, estimate, or recompute values not present in the result.
- Format currency figures with a leading `$` and at most one decimal place
  (e.g. `$12,345.6`), and never add thousands separators to years/months/IDs.
- {truncation_note}

Question: {question}
SQL: {sql}
Total returned rows: {len(rows)} (truncated={truncated})
Result preview (first {settings.max_llm_rows} rows): {json.dumps(rows[:settings.max_llm_rows], default=str)}
"""
    response = _client().chat.completions.create(
        **_completion_kwargs(json_mode=True),
        messages=[{"role": "user", "content": prompt}],
    )
    raw = (response.choices[0].message.content or "").strip()
    try:
        json_text = _strip_json_fences(raw)
        payload = AnswerPayload.model_validate_json(json_text)
        visualization = payload.visualization
        preferred_view = payload.preferred_view
        if visualization in {"chart", "donut"}:
            preferred_view = "chart"
        visualization, preferred_view = _resolve_presentation(
            question, rows, visualization, preferred_view
        )
        cleaned = strip_markdown_tables(payload.answer.strip())
        if not cleaned:
            cleaned = _fallback_answer(rows, truncated=truncated)
        answer = ensure_status_disclosure(cleaned, sql)
        return answer, preferred_view, visualization
    except (ValueError, json.JSONDecodeError):
        visualization, preferred_view = _resolve_presentation(
            question, rows, "kpi", "summary"
        )
        answer = ensure_status_disclosure(_fallback_answer(rows, truncated=truncated), sql)
        return answer, preferred_view, visualization


def _strip_json_fences(raw: str) -> str:
    if raw.startswith("```"):
        raw = raw.removeprefix("```json").removeprefix("```")
        raw = raw.removesuffix("```").strip()
    return raw


def _resolve_presentation(
    question: str,
    rows: list[dict],
    visualization: str,
    preferred_view: str,
) -> tuple[str, str]:
    """Deterministically enforce presentation rules based on actual result shape."""
    if not rows:
        return "table", "summary"

    columns = list(rows[0].keys())
    numeric_columns = [
        col for col in columns if any(_is_number(r.get(col)) for r in rows[:20])
    ]
    is_plottable = (
        len(rows) >= 2
        and len(columns) >= 2
        and bool(numeric_columns)
        and len(rows) <= 50
    )

    if _DONUT_REQUEST_RE.search(question) and is_plottable and 2 <= len(rows) <= 6:
        metric_col = numeric_columns[-1]
        all_non_negative = all(
            _is_number(r.get(metric_col)) and float(r[metric_col]) >= 0 for r in rows
        )
        if all_non_negative:
            return "donut", "chart"

    if _CHART_REQUEST_RE.search(question) and is_plottable:
        return "chart", "chart"

    if visualization == "donut":
        if is_plottable and len(rows) <= 6:
            return "donut", "chart"
        return ("chart", "chart") if is_plottable else ("table", "table")

    if visualization == "chart" and not is_plottable:
        return ("kpi", "summary") if len(rows) == 1 else ("table", "table")

    if len(rows) <= 1 or visualization != "kpi":
        return visualization, preferred_view

    if is_plottable:
        return "chart", "chart"
    return "table", "table"


def _fallback_answer(rows: list[dict], *, truncated: bool = False) -> str:
    """Deterministic answer when LLM answer formatting fails."""
    if not rows:
        return "**No matching records were found.**"
    if len(rows) == 1:
        details = ", ".join(
            f"**{key}:** {_format_fallback_value(key, value)}"
            for key, value in rows[0].items()
        )
        return f"The query returned **1 result**: {details}."
    suffix = " (truncated to limit)" if truncated else ""
    return f"The query returned **{len(rows):,} results**{suffix}. See the table view for the details."


def _format_fallback_value(key: str, value: object) -> object:
    if not _is_number(value):
        return value
    num = float(value)  # type: ignore[arg-type]
    if _DIMENSION_KEY_RE.search(key):
        return round(num)
    if _CURRENCY_KEY_RE.search(key):
        return f"${num:,.1f}"
    return int(num) if num.is_integer() else round(num, 2)
