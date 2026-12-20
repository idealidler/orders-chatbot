"""Golden accuracy evaluation runner for the Orders Chatbot text-to-SQL pipeline.

Usage:
  # Validate reference SQL offline (CI-friendly, no OpenAI calls):
  .venv/bin/python backend/evals/run_eval.py --dry-run

  # Run full live eval against configured OPENAI_API_KEY:
  .venv/bin/python backend/evals/run_eval.py

  # Override model or run a single case:
  .venv/bin/python backend/evals/run_eval.py --model gpt-4o-mini --case kpi_default_revenue
"""
import argparse
from dataclasses import asdict, dataclass
import json
from pathlib import Path
import sys
import time

import duckdb

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app import config, db, llm, sql_guard

DEFAULT_CASES_PATH = Path(__file__).resolve().parent / "cases.json"
DEFAULT_REPORT_PATH = Path(__file__).resolve().parent / "last_report.json"


@dataclass
class CaseResult:
    id: str
    category: str
    question: str
    passed: bool
    checks: list[str]
    failures: list[str]
    expected_status: str
    actual_status: str
    visualization: str | None
    sql: str | None
    repaired: bool
    latency_ms: int
    answer_preview: str


def _is_num(value: object) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _nums_close(actual: float, expected: float, abs_tol: float = 0.05, rel_tol: float = 0.002) -> bool:
    return abs(actual - expected) <= max(abs_tol, abs(expected) * rel_tol)


def _extract_scalar(rows: list[dict]) -> float | None:
    if len(rows) != 1:
        return None
    for value in rows[0].values():
        if _is_num(value):
            return float(value)
    return None


def _extract_label_metric_maps(rows: list[dict]) -> list[dict[str, float]] | None:
    if not rows:
        return [{}]
    cols = list(rows[0].keys())
    if len(cols) < 2:
        return None
    label_col = cols[0]
    numeric_cols = [c for c in cols[1:] if _is_num(rows[0].get(c))]
    if not numeric_cols:
        return None
    maps: list[dict[str, float]] = []
    for metric_col in numeric_cols:
        result: dict[str, float] = {}
        valid = True
        for row in rows:
            label = str(row.get(label_col, "")).strip().lower()
            val = row.get(metric_col)
            if not _is_num(val):
                valid = False
                break
            result[label] = float(val)
        if valid:
            maps.append(result)
    return maps or None


def _has_completed_filter(sql: str) -> bool:
    lowered = sql.lower()
    return (
        "is_completed_order" in lowered
        or "'completed'" in lowered
        or "completed_revenue" in lowered
    )


def _compare_results(case: dict, actual_rows: list[dict], expected_rows: list[dict]) -> tuple[bool, str]:
    mode = case.get("comparison", "scalar")

    if mode == "scalar":
        expected_val = _extract_scalar(expected_rows)
        actual_val = _extract_scalar(actual_rows)
        if actual_val is None:
            return False, f"expected scalar {expected_val}, got rows={actual_rows[:3]}"
        if expected_val is not None and _nums_close(actual_val, expected_val):
            return True, f"scalar matched ({actual_val} vs {expected_val})"
        return False, f"scalar mismatch: actual={actual_val}, expected={expected_val}"

    if mode == "zero_or_empty":
        if not actual_rows:
            return True, "empty result set"
        actual_val = _extract_scalar(actual_rows)
        if actual_val is not None and _nums_close(actual_val, 0.0):
            return True, "scalar zero matched"
        return False, f"expected empty/zero, got rows={actual_rows[:3]}"

    if mode == "row_count":
        if len(actual_rows) == len(expected_rows):
            return True, f"row_count matched ({len(actual_rows)})"
        return False, f"row_count mismatch: actual={len(actual_rows)}, expected={len(expected_rows)}"

    if mode == "top_label":
        if not actual_rows or not expected_rows:
            return False, f"missing row: actual={actual_rows[:2]}, expected={expected_rows[:2]}"
        expected_label = str(next(iter(expected_rows[0].values()))).strip().lower()
        actual_values = [str(v).strip().lower() for v in actual_rows[0].values() if v is not None]
        if expected_label in actual_values:
            return True, f"top_label matched ({expected_label})"
        return False, f"top_label mismatch: expected '{expected_label}', got {actual_rows[0]}"

    if mode == "label_metric":
        expected_maps = _extract_label_metric_maps(expected_rows)
        actual_maps = _extract_label_metric_maps(actual_rows)
        if expected_maps is None or actual_maps is None:
            return False, f"could not extract label/metric pairs: actual={actual_rows[:3]}"
        expected_map = expected_maps[-1]
        for actual_map in actual_maps:
            if set(actual_map.keys()) == set(expected_map.keys()) and all(
                _nums_close(actual_map[k], v) for k, v in expected_map.items()
            ):
                return True, f"label_metric matched ({len(expected_map)} rows)"
        actual_map = actual_maps[-1]
        if set(actual_map.keys()) != set(expected_map.keys()):
            return False, f"label keys mismatch: actual={sorted(actual_map.keys())}, expected={sorted(expected_map.keys())}"
        for key, exp_val in expected_map.items():
            if not _nums_close(actual_map[key], exp_val):
                return False, f"value mismatch for '{key}': actual={actual_map[key]}, expected={exp_val}"
        return True, f"label_metric matched ({len(expected_map)} rows)"

    return False, f"unknown comparison mode: {mode}"


def _run_dry(cases: list[dict]) -> int:
    failures = 0
    for case in cases:
        if case["expected_status"] != "ok":
            print(f"[DRY OK]   {case['id']} (refusal case)")
            continue
        try:
            safe = sql_guard.validate_select_only(case["reference_sql"])
            res = db.run_query(safe)
            print(f"[DRY OK]   {case['id']} -> {len(res.rows)} rows | sample={res.rows[:1]}")
        except Exception as exc:
            failures += 1
            print(f"[DRY FAIL] {case['id']} -> {exc}")
    print(f"\nDry run complete: {len(cases) - failures}/{len(cases)} passed.")
    return 1 if failures else 0


def _run_case_live(case: dict) -> CaseResult:
    start = time.perf_counter()
    checks: list[str] = []
    failures: list[str] = []
    history = case.get("history", [])
    expected_status = case["expected_status"]
    repaired = False
    safe_sql: str | None = None
    visualization: str | None = None
    answer_preview = ""

    try:
        llm_output = llm.generate_sql(case["question"], history=history)
    except Exception as exc:
        elapsed = int((time.perf_counter() - start) * 1000)
        return CaseResult(
            id=case["id"],
            category=case["category"],
            question=case["question"],
            passed=False,
            checks=checks,
            failures=[f"generate_sql failed: {exc}"],
            expected_status=expected_status,
            actual_status="error",
            visualization=None,
            sql=None,
            repaired=False,
            latency_ms=elapsed,
            answer_preview="",
        )

    if llm_output.startswith("CANNOT_ANSWER"):
        elapsed = int((time.perf_counter() - start) * 1000)
        passed = expected_status == "cannot_answer"
        if passed:
            checks.append("correctly refused")
        else:
            failures.append(f"unexpected refusal: {llm_output}")
        return CaseResult(
            id=case["id"],
            category=case["category"],
            question=case["question"],
            passed=passed,
            checks=checks,
            failures=failures,
            expected_status=expected_status,
            actual_status="cannot_answer",
            visualization=None,
            sql=None,
            repaired=False,
            latency_ms=elapsed,
            answer_preview=llm_output[:160],
        )

    if expected_status == "cannot_answer":
        elapsed = int((time.perf_counter() - start) * 1000)
        return CaseResult(
            id=case["id"],
            category=case["category"],
            question=case["question"],
            passed=False,
            checks=checks,
            failures=[f"expected CANNOT_ANSWER, got SQL: {llm_output}"],
            expected_status=expected_status,
            actual_status="ok",
            visualization=None,
            sql=llm_output,
            repaired=False,
            latency_ms=elapsed,
            answer_preview="",
        )

    result = None
    for attempt in range(config.settings.max_sql_retries + 1):
        try:
            safe_sql = sql_guard.validate_select_only(llm_output)
            result = db.run_query(safe_sql)
            break
        except sql_guard.UnsafeSQLError as exc:
            failures.append(f"sql_guard blocked SQL: {exc} | sql={llm_output}")
            break
        except duckdb.Error as exc:
            if attempt >= config.settings.max_sql_retries:
                failures.append(f"DuckDB error after repair: {exc} | sql={safe_sql}")
                break
            repaired = True
            llm_output = llm.repair_sql(case["question"], safe_sql or llm_output, str(exc), history=history)
            if llm_output.startswith("CANNOT_ANSWER"):
                failures.append(f"repair refused: {llm_output}")
                break

    if result is None:
        elapsed = int((time.perf_counter() - start) * 1000)
        return CaseResult(
            id=case["id"],
            category=case["category"],
            question=case["question"],
            passed=False,
            checks=checks,
            failures=failures,
            expected_status=expected_status,
            actual_status="error",
            visualization=None,
            sql=safe_sql,
            repaired=repaired,
            latency_ms=elapsed,
            answer_preview="",
        )

    expected_rows = db.run_query(sql_guard.validate_select_only(case["reference_sql"])).rows
    data_ok, data_msg = _compare_results(case, result.rows, expected_rows)
    (checks if data_ok else failures).append(data_msg)

    if case.get("require_completed_filter") and safe_sql:
        if _has_completed_filter(safe_sql):
            checks.append("completed filter present in SQL")
        else:
            failures.append("missing Completed order status filter in SQL")

    answer, _pref_view, visualization = llm.generate_natural_language_answer(
        case["question"],
        safe_sql or "",
        result.rows,
        truncated=result.truncated,
    )
    answer_preview = answer.replace("\n", " ")[:180]

    expected_viz = case.get("expected_viz")
    if expected_viz:
        if visualization in expected_viz:
            checks.append(f"viz matched ({visualization})")
        else:
            failures.append(f"viz mismatch: actual={visualization}, expected in {expected_viz}")

    if case.get("require_completed_mention"):
        if "completed" in answer.lower():
            checks.append("answer discloses Completed filter")
        else:
            failures.append(f"answer did not disclose Completed status scope: {answer_preview}")

    elapsed = int((time.perf_counter() - start) * 1000)
    return CaseResult(
        id=case["id"],
        category=case["category"],
        question=case["question"],
        passed=not failures,
        checks=checks,
        failures=failures,
        expected_status=expected_status,
        actual_status="ok",
        visualization=visualization,
        sql=safe_sql,
        repaired=repaired,
        latency_ms=elapsed,
        answer_preview=answer_preview,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Run Orders Chatbot golden accuracy evals.")
    parser.add_argument("--cases", type=Path, default=DEFAULT_CASES_PATH)
    parser.add_argument("--output", type=Path, default=DEFAULT_REPORT_PATH)
    parser.add_argument("--dry-run", action="store_true", help="Validate reference SQL offline only.")
    parser.add_argument("--model", type=str, default=None, help="Override OpenAI model name.")
    parser.add_argument(
        "--reasoning-effort",
        type=str,
        default=None,
        help="Override reasoning effort (low, medium, high, or none).",
    )
    parser.add_argument("--case", type=str, default=None, help="Run only a single case ID.")
    args = parser.parse_args()

    cases = json.loads(args.cases.read_text(encoding="utf-8"))
    if args.case:
        cases = [c for c in cases if c["id"] == args.case]
        if not cases:
            print(f"Case ID not found: {args.case}", file=sys.stderr)
            return 2

    if args.dry_run:
        return _run_dry(cases)

    if args.model or args.reasoning_effort is not None:
        from dataclasses import replace
        updates: dict[str, object] = {}
        if args.model:
            updates["openai_model"] = args.model
        if args.reasoning_effort is not None:
            effort = args.reasoning_effort.strip().lower()
            updates["openai_reasoning_effort"] = None if (not effort or effort == "none") else effort
        new_settings = replace(config.settings, **updates)
        config.settings = new_settings
        llm.settings = new_settings

    print(
        f"Running {len(cases)} live eval cases against model={llm.settings.openai_model} "
        f"(reasoning_effort={llm.settings.openai_reasoning_effort})...\n"
    )
    results: list[CaseResult] = []
    for case in cases:
        res = _run_case_live(case)
        results.append(res)
        badge = "PASS" if res.passed else "FAIL"
        repair_tag = " [REPAIRED]" if res.repaired else ""
        print(f"[{badge}] {res.id:28s} ({res.latency_ms:4d}ms){repair_tag}")
        if not res.passed:
            for reason in res.failures:
                print(f"       -> {reason}")
            if res.sql:
                print(f"       -> SQL: {res.sql}")
            # Fail fast on authentication errors rather than hitting every case.
            if any("401" in f or "expired_secret_key" in f or "invalid_api_key" in f for f in res.failures):
                print("\nAborting early: OpenAI authentication failed (check OPENAI_API_KEY in .env).")
                return 2

    passed_count = sum(1 for r in results if r.passed)
    by_category: dict[str, list[bool]] = {}
    for r in results:
        by_category.setdefault(r.category, []).append(r.passed)

    print("\n=== Summary by category ===")
    for cat, outcomes in by_category.items():
        print(f"  {cat:14s}: {sum(outcomes)}/{len(outcomes)}")

    avg_ms = int(sum(r.latency_ms for r in results) / max(len(results), 1))
    print(f"\nOverall: {passed_count}/{len(results)} passed ({passed_count * 100.0 / max(len(results), 1):.1f}%), avg latency {avg_ms}ms")

    report = {
        "model": llm.settings.openai_model,
        "reasoning_effort": llm.settings.openai_reasoning_effort,
        "total": len(results),
        "passed": passed_count,
        "accuracy_pct": round(passed_count * 100.0 / max(len(results), 1), 1),
        "avg_latency_ms": avg_ms,
        "results": [asdict(r) for r in results],
    }
    args.output.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Report saved to {args.output}")
    return 0 if passed_count == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(main())
