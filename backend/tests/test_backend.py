"""Unit and API tests for the Orders Chatbot backend."""
from decimal import Decimal
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient

from app import config, db, guards, llm, main, schema_context, sql_guard, telemetry
from app.sql_guard import UnsafeSQLError, validate_select_only


class TestSqlGuard(unittest.TestCase):
    def test_allows_valid_queries(self):
        valid = [
            "SELECT COUNT(DISTINCT order_id) FROM obt_orders",
            "SELECT * FROM marts.obt_orders LIMIT 5",
            "SELECT COUNT(*) FROM dim_customers WHERE NOT has_placed_order",
            "WITH yearly AS (SELECT EXTRACT(YEAR FROM order_date) AS y, SUM(line_item_revenue) AS rev FROM obt_orders GROUP BY 1) SELECT * FROM yearly ORDER BY y",
            "SELECT 'gross' AS kind, SUM(line_item_revenue) AS rev FROM obt_orders UNION ALL SELECT 'completed', SUM(line_item_revenue) FROM obt_orders WHERE is_completed_order",
            "```sql\nSELECT category, SUM(line_item_revenue) FROM obt_orders GROUP BY 1\n```",
            "SELECT * FROM (SELECT order_id FROM obt_orders) sub LIMIT 10",
        ]
        for query in valid:
            with self.subTest(query=query):
                result = validate_select_only(query)
                self.assertTrue(result)

    def test_blocks_unsafe_or_disallowed_queries(self):
        unsafe = [
            "",
            "   ",
            "SELECT 1; DROP TABLE obt_orders",
            "DELETE FROM obt_orders",
            "INSERT INTO obt_orders VALUES (1)",
            "UPDATE obt_orders SET price = 0",
            "DROP TABLE obt_orders",
            "COPY obt_orders TO '/tmp/out.csv'",
            "PRAGMA version",
            "SHOW TABLES",
            "DESCRIBE obt_orders",
            "ATTACH '/tmp/evil.db' AS evil",
            "SELECT * FROM stg_orders",
            "SELECT * FROM raw.orders",
            "SELECT * FROM raw_orders",
            "SELECT * FROM main.obt_orders",
            "SELECT * FROM information_schema.tables",
            "SELECT * FROM pg_catalog.pg_tables",
            "SELECT * FROM other_catalog.marts.obt_orders",
            "SELECT * FROM pg_read_file('/etc/passwd')",
            "SELECT pg_sleep(1) FROM obt_orders LIMIT 1",
            "SELECT version() FROM obt_orders LIMIT 1",
            "SELECT current_setting('search_path') FROM obt_orders LIMIT 1",
            "SELECT current_user FROM obt_orders LIMIT 1",
            "SELECT * FROM dblink('dbname=postgres', 'select 1')",
            "SELECT * FROM read_csv('/etc/passwd')",
            "SELECT * FROM duckdb_secrets()",
            "SELECT * INTO new_table FROM obt_orders",
            "SELECT * FROM obt_orders WHERE order_id = $1",
        ]
        for query in unsafe:
            with self.subTest(query=query):
                with self.assertRaises(UnsafeSQLError):
                    validate_select_only(query)


class TestDbLayer(unittest.TestCase):
    def test_read_only_and_search_path(self):
        con = db._connect_readonly()
        try:
            with con.cursor() as cur:
                cur.execute("SHOW transaction_read_only")
                self.assertEqual(cur.fetchone(), ("on",))
                cur.execute("SHOW search_path")
                self.assertEqual(cur.fetchone(), ("marts",))
        finally:
            con.rollback()
            con.close()

    def test_decimal_normalization_and_types(self):
        result = db.run_query(
            "SELECT category, SUM(line_item_revenue) AS total_revenue, "
            "SUM(line_item_revenue) / NULLIF(COUNT(DISTINCT order_id), 0) AS avg_order_value "
            "FROM obt_orders GROUP BY 1 ORDER BY 2 DESC"
        )
        self.assertFalse(result.truncated)
        self.assertEqual(len(result.rows), 3)
        for row in result.rows:
            self.assertIsInstance(row["total_revenue"], (int, float))
            self.assertIsInstance(row["avg_order_value"], (int, float))
            self.assertNotIsInstance(row["total_revenue"], Decimal)

    def test_truncation_flag(self):
        result = db.run_query("SELECT order_item_sk FROM obt_orders", max_rows=5)
        self.assertEqual(len(result.rows), 5)
        self.assertTrue(result.truncated)

    def test_dim_customers_includes_zero_order_customers(self):
        result = db.run_query(
            "SELECT COUNT(*) AS total_customers, "
            "COUNT(*) FILTER (WHERE NOT has_placed_order) AS inactive_customers "
            "FROM dim_customers"
        )
        self.assertGreaterEqual(result.rows[0]["total_customers"], 500)
        self.assertGreaterEqual(result.rows[0]["inactive_customers"], 1)

    def test_readiness_and_date_coverage(self):
        ok, err = db.check_db_ready()
        self.assertTrue(ok, err)
        coverage = db.get_date_coverage()
        self.assertIn("2023-02-21", coverage)
        self.assertIn("Order-date coverage:", coverage)


class TestSchemaContext(unittest.TestCase):
    def test_loads_both_marts_and_coverage(self):
        ok, err = schema_context.check_manifest_ready()
        self.assertTrue(ok, err)
        context = schema_context.load_schema_context()
        self.assertIn("Table: obt_orders", context)
        self.assertIn("Table: dim_customers", context)
        self.assertIn("Order-date coverage:", context)


class TestLlmHelpers(unittest.TestCase):
    def test_presentation_handles_decimal_and_multi_row(self):
        rows = [
            {"category": "Electronics", "total_revenue": Decimal("3165800.00")},
            {"category": "Furniture", "total_revenue": Decimal("1378100.00")},
            {"category": "Accessories", "total_revenue": Decimal("553940.00")},
        ]
        self.assertEqual(
            llm._resolve_presentation("Show a chart of revenue by category", rows, "kpi", "summary"),
            ("chart", "chart"),
        )
        self.assertEqual(
            llm._resolve_presentation("Show revenue share by category", rows, "table", "table"),
            ("donut", "chart"),
        )
        self.assertEqual(
            llm._resolve_presentation("Revenue by category", rows, "kpi", "summary"),
            ("chart", "chart"),
        )

    def test_presentation_single_row_and_empty(self):
        self.assertEqual(
            llm._resolve_presentation("Total revenue?", [{"total_revenue": 4177285}], "kpi", "summary"),
            ("kpi", "summary"),
        )
        self.assertEqual(
            llm._resolve_presentation("Anything?", [], "kpi", "summary"),
            ("table", "summary"),
        )

    def test_fallback_value_formatting(self):
        self.assertEqual(llm._format_fallback_value("total_revenue", Decimal("1234.5")), "$1,234.5")
        self.assertEqual(llm._format_fallback_value("avg_order_value", 204.25), "$204.2")
        self.assertEqual(llm._format_fallback_value("order_year", 2025), 2025)
        self.assertEqual(llm._format_fallback_value("is_completed", True), True)

    def test_completion_kwargs_handles_reasoning_model(self):
        from dataclasses import replace
        orig = llm.settings
        try:
            llm.settings = replace(orig, openai_model="gpt-6-luna", openai_reasoning_effort="medium")
            kwargs = llm._completion_kwargs(json_mode=True)
            self.assertEqual(kwargs["model"], "gpt-6-luna")
            self.assertEqual(kwargs["reasoning_effort"], "medium")
            self.assertNotIn("temperature", kwargs)
            self.assertEqual(kwargs["response_format"], {"type": "json_object"})

            llm.settings = replace(orig, openai_model="gpt-4o-mini", openai_reasoning_effort=None)
            legacy = llm._completion_kwargs()
            self.assertEqual(legacy["temperature"], 0)
            self.assertNotIn("reasoning_effort", legacy)
        finally:
            llm.settings = orig

    def test_ensure_status_disclosure(self):
        sql_completed = "SELECT SUM(line_item_revenue) FROM obt_orders WHERE is_completed_order = TRUE"
        self.assertIn(
            "Completed orders only",
            llm.ensure_status_disclosure("Total revenue is **$4,177,285**.", sql_completed),
        )
        # Do not duplicate when already mentioned.
        already = "Total revenue is **$4,177,285** (Completed orders only)."
        self.assertEqual(llm.ensure_status_disclosure(already, sql_completed), already)
        # Do not mislabel multi-status queries.
        multi = "SELECT order_status, SUM(line_item_revenue) FROM obt_orders WHERE order_status IN ('Completed', 'Returned') GROUP BY 1"
        self.assertEqual(llm.ensure_status_disclosure("Breakdown shown.", multi), "Breakdown shown.")

    def test_strip_markdown_tables(self):
        multiline = (
            "Revenue peaked at **$1,473,775** in 2025, then fell **39.0%** in 2026.\n\n"
            "| Year | Revenue | Change |\n"
            "| --- | ---: | ---: |\n"
            "| 2025 | $1,473,775 | +12.1% |\n"
            "| 2026 | $898,385 | -39.0% |"
        )
        self.assertEqual(
            llm.strip_markdown_tables(multiline),
            "Revenue peaked at **$1,473,775** in 2025, then fell **39.0%** in 2026.",
        )
        flattened = (
            "Revenue peaked at $1,473,775 in 2025. "
            "| Year | Revenue | |---|---:| | 2025 | $1,473,775 |"
        )
        self.assertEqual(
            llm.strip_markdown_tables(flattened),
            "Revenue peaked at $1,473,775 in 2025.",
        )


class TestGuardsAndTelemetry(unittest.TestCase):
    def test_rate_limiter_enforces_limit(self):
        limiter = guards.SlidingWindowRateLimiter(max_requests=2, window_seconds=60)
        self.assertEqual(limiter.allow("1.2.3.4")[0], True)
        self.assertEqual(limiter.allow("1.2.3.4")[0], True)
        allowed, retry_after = limiter.allow("1.2.3.4")
        self.assertFalse(allowed)
        self.assertGreaterEqual(retry_after, 1)
        self.assertEqual(limiter.allow("5.6.7.8")[0], True)

    def test_query_cache_lru_and_key_normalization(self):
        cache = guards.QueryCache(max_entries=2, ttl_seconds=60)
        k1 = cache.build_key(model="gpt-6-luna", reasoning_effort="medium", question="  Total   Revenue? ", history=[])
        k2 = cache.build_key(model="gpt-6-luna", reasoning_effort="medium", question="total revenue?", history=[])
        self.assertEqual(k1, k2)
        cache.set(k1, {"status": "ok", "answer": "a"})
        self.assertEqual(cache.get(k2), {"status": "ok", "answer": "a"})
        k3 = cache.build_key(model="gpt-6-luna", reasoning_effort="medium", question="orders?", history=[])
        k4 = cache.build_key(model="gpt-6-luna", reasoning_effort="medium", question="customers?", history=[])
        cache.set(k3, {"status": "ok", "answer": "b"})
        cache.set(k4, {"status": "ok", "answer": "c"})
        self.assertIsNone(cache.get(k1))  # evicted as LRU


class TestApiEndpoints(unittest.TestCase):
    def setUp(self):
        import tempfile
        self._tmpdir = tempfile.TemporaryDirectory()
        self._orig_settings = telemetry.settings
        from dataclasses import replace
        telemetry.settings = replace(
            config.settings,
            telemetry_db_path=Path(self._tmpdir.name) / "telemetry.db",
        )
        telemetry._initialized_path = None
        main.rate_limiter.reset()
        main.metrics_rate_limiter.reset()
        main.query_cache.clear()
        main.metrics_cache.clear()
        self.client = TestClient(main.app)

    def tearDown(self):
        telemetry.settings = self._orig_settings
        telemetry._initialized_path = None
        self._tmpdir.cleanup()

    def test_metrics_caching_and_multiselect_parsing(self):
        fake = {"kpi": {"total_revenue": 100}, "monthly": [], "by_category": [], "by_segment_region": []}
        with patch.object(main, "fetch_dashboard_metrics", return_value=fake) as mock_fetch:
            r1 = self.client.get("/metrics")
            r2 = self.client.get("/metrics")
            r3 = self.client.get("/metrics?year=2025&year=2024&segment=Enterprise,SMB")
            r4 = self.client.get("/metrics?year=2024,2025&segment=SMB&segment=Enterprise")
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertEqual(r3.status_code, 200)
        self.assertEqual(r4.status_code, 200)
        self.assertEqual(mock_fetch.call_count, 2)
        mock_fetch.assert_called_with(
            years=[2024, 2025],
            segments=["Enterprise", "SMB"],
            regions=None,
            categories=None,
        )
        bad = self.client.get("/metrics?year=notayear")
        self.assertEqual(bad.status_code, 422)

    def test_health_ok(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["database"], "ok")
        self.assertEqual(body["manifest"], "ok")
        self.assertEqual(body["model"], config.settings.openai_model)

    def test_query_caching_and_bypass(self):
        sql = "SELECT COUNT(DISTINCT order_id) AS total_orders FROM obt_orders"
        with (
            patch.object(main, "generate_sql", return_value=sql) as mock_gen,
            patch.object(
                main,
                "generate_natural_language_answer",
                return_value=("There are **2,500** orders.", "summary", "kpi"),
            ),
        ):
            r1 = self.client.post("/query", json={"question": "How many orders?"})
            r2 = self.client.post("/query", json={"question": "  how many orders? "})
            r3 = self.client.post("/query", json={"question": "How many orders?", "bypass_cache": True})

        self.assertEqual(r1.status_code, 200)
        self.assertFalse(r1.json()["cached"])
        self.assertTrue(r2.json()["cached"])
        self.assertFalse(r3.json()["cached"])
        self.assertEqual(mock_gen.call_count, 2)
        self.assertTrue(r1.json()["query_id"])

    def test_query_blank_returns_422(self):
        response = self.client.post("/query", json={"question": "   "})
        self.assertEqual(response.status_code, 422)

    def test_query_cannot_answer(self):
        with patch.object(main, "generate_sql", return_value="CANNOT_ANSWER: No profit margin data."):
            response = self.client.post("/query", json={"question": "What is our profit margin?"})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["status"], "cannot_answer")
        self.assertEqual(body["reason"], "No profit margin data.")
        self.assertFalse(body["cached"])
        self.assertTrue(body["query_id"])

    def test_query_happy_path_and_reconciliation(self):
        expected = db.run_query(
            "SELECT SUM(completed_orders) AS total_orders, "
            "SUM(completed_revenue) AS completed_revenue "
            "FROM dim_customers"
        ).rows[0]
        sql = (
            "SELECT COUNT(DISTINCT order_id) AS total_orders, "
            "SUM(line_item_revenue) AS completed_revenue "
            "FROM obt_orders WHERE is_completed_order = true"
        )
        with (
            patch.object(main, "generate_sql", return_value=sql),
            patch.object(
                main,
                "generate_natural_language_answer",
                return_value=("Completed revenue reconciled.", "summary", "kpi"),
            ),
        ):
            response = self.client.post("/query", json={"question": "Completed orders and revenue?"})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["status"], "ok")
        self.assertEqual(data["rows"][0]["total_orders"], expected["total_orders"])
        self.assertEqual(data["rows"][0]["completed_revenue"], expected["completed_revenue"])
        self.assertFalse(data["truncated"])

    def test_query_blocks_unsafe_sql(self):
        with patch.object(main, "generate_sql", return_value="SELECT * FROM pg_read_file('/etc/passwd')"):
            response = self.client.post("/query", json={"question": "Read passwd"})
        self.assertEqual(response.status_code, 500)

    def test_query_self_repairs_db_error_once(self):
        expected_orders = db.run_query(
            "SELECT COUNT(DISTINCT order_id) AS total_orders FROM obt_orders"
        ).rows[0]["total_orders"]
        bad_sql = "SELECT nonexistent_column FROM obt_orders"
        good_sql = "SELECT COUNT(DISTINCT order_id) AS total_orders FROM obt_orders"
        with (
            patch.object(main, "generate_sql", return_value=bad_sql),
            patch.object(main, "repair_sql", return_value=good_sql) as mock_repair,
            patch.object(
                main,
                "generate_natural_language_answer",
                return_value=("Order count retrieved.", "summary", "kpi"),
            ),
        ):
            response = self.client.post("/query", json={"question": "How many orders?"})
        self.assertEqual(response.status_code, 200)
        mock_repair.assert_called_once()
        self.assertEqual(response.json()["rows"][0]["total_orders"], expected_orders)

    def test_query_passes_history_to_generate_sql(self):
        history = [
            {
                "question": "Revenue by category?",
                "sql": "SELECT category, SUM(line_item_revenue) AS revenue FROM obt_orders WHERE is_completed_order = true GROUP BY 1",
            }
        ]
        follow_up_sql = (
            "SELECT category, SUM(line_item_revenue) AS revenue FROM obt_orders "
            "WHERE is_completed_order = true AND order_date >= DATE '2025-01-01' "
            "AND order_date < DATE '2026-01-01' GROUP BY 1"
        )
        with (
            patch.object(main, "generate_sql", return_value=follow_up_sql) as mock_gen,
            patch.object(
                main,
                "generate_natural_language_answer",
                return_value=("Here is 2025 revenue by category (Completed orders only).", "chart", "chart"),
            ),
        ):
            response = self.client.post(
                "/query",
                json={"question": "Now just for 2025", "history": history},
            )
        self.assertEqual(response.status_code, 200)
        mock_gen.assert_called_once_with("Now just for 2025", history=history)
        self.assertEqual(response.json()["visualization"], "chart")

    def test_query_rejects_oversized_history(self):
        too_many = [
            {"question": f"Q{i}", "sql": "SELECT 1 FROM obt_orders"}
            for i in range(llm.MAX_HISTORY_TURNS + 1)
        ]
        response = self.client.post("/query", json={"question": "Follow up?", "history": too_many})
        self.assertEqual(response.status_code, 422)

    def test_query_llm_error_does_not_leak_exception(self):
        with patch.object(main, "generate_sql", side_effect=RuntimeError("secret-provider-token-123")):
            response = self.client.post("/query", json={"question": "Total revenue?"})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("secret-provider-token-123", json.dumps(response.json()))


if __name__ == "__main__":
    unittest.main()
