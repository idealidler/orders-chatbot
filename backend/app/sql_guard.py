"""AST-based allowlist validator for LLM-generated DuckDB SQL.

Only a single read-only query (SELECT or set operation such as UNION /
INTERSECT / EXCEPT, optionally with CTEs) referencing allowlisted mart
tables is permitted. Table-returning functions, external readers,
system catalogs, DDL/DML, INTO clauses, and multi-statement inputs are
rejected unconditionally.
"""
import re

import sqlglot
from sqlglot import exp

from .config import ALLOWED_TABLES

ALLOWED_SCHEMAS: frozenset[str] = frozenset({"main"})

# Defense-in-depth blocklist for scalar/table functions that read external
# resources, inspect environment/configuration, or execute nested SQL.
BLOCKED_FUNCTIONS: frozenset[str] = frozenset(
    {
        "read_csv",
        "read_csv_auto",
        "read_parquet",
        "read_json",
        "read_json_auto",
        "read_ndjson",
        "read_ndjson_auto",
        "read_text",
        "read_blob",
        "read_xlsx",
        "sniff_csv",
        "glob",
        "postgres_scan",
        "sqlite_scan",
        "mysql_scan",
        "iceberg_scan",
        "delta_scan",
        "query",
        "query_table",
        "getenv",
        "current_setting",
        "current_user",
        "session_user",
        "http_get",
        "http_post",
    }
)

BLOCKED_FUNCTION_PREFIXES: tuple[str, ...] = ("duckdb_", "pragma_")

_CODE_FENCE_RE = re.compile(
    r"^\s*```(?:sql)?\s*(.*?)\s*```\s*$",
    re.IGNORECASE | re.DOTALL,
)


class UnsafeSQLError(ValueError):
    """Raised when generated SQL fails the safety allowlist check."""


def _strip_code_fences(sql: str) -> str:
    stripped = sql.strip()
    match = _CODE_FENCE_RE.match(stripped)
    return match.group(1).strip() if match else stripped


def _collect_cte_names(statement: exp.Expression) -> set[str]:
    return {
        cte.alias_or_name.lower()
        for cte in statement.find_all(exp.CTE)
        if cte.alias_or_name
    }


def _validate_table_ref(table: exp.Table, cte_names: set[str]) -> None:
    # Reject table-valued function calls wrapped inside a FROM/JOIN Table node
    # (e.g. SELECT * FROM read_csv('/etc/passwd') or duckdb_secrets()).
    if not isinstance(table.this, exp.Identifier):
        raise UnsafeSQLError(
            f"Table-valued function or dynamic source is not allowed: {table.sql(dialect='duckdb')}"
        )

    if table.catalog:
        raise UnsafeSQLError(f"Cross-catalog references are not allowed: {table.sql(dialect='duckdb')}")

    if table.db and table.db.lower() not in ALLOWED_SCHEMAS:
        raise UnsafeSQLError(f"Schema '{table.db}' is not allowed.")

    name = table.name.lower()
    if not name:
        raise UnsafeSQLError("Empty or dynamic table reference is not allowed.")

    if name not in ALLOWED_TABLES and name not in cte_names:
        raise UnsafeSQLError(
            f"Table '{table.name}' is not allowed. Permitted tables: {sorted(ALLOWED_TABLES)}."
        )


def _validate_functions(statement: exp.Expression) -> None:
    for func in statement.find_all(exp.Func):
        # For unknown/dialect-specific functions, sqlglot returns an Anonymous
        # node whose sql_name() is the literal string "ANONYMOUS" — read .name.
        if isinstance(func, exp.Anonymous):
            name = (func.name or "").lower()
        else:
            name = (func.sql_name() or "").lower()
        if name in BLOCKED_FUNCTIONS or name.startswith(BLOCKED_FUNCTION_PREFIXES):
            raise UnsafeSQLError(f"Function '{name}' is not allowed.")


def validate_select_only(
    sql: str,
    allowed_tables: frozenset[str] = ALLOWED_TABLES,
) -> str:
    """Validate and normalize `sql` to a single safe read-only DuckDB query.

    Raises UnsafeSQLError on any violation.
    """
    cleaned = _strip_code_fences(sql)
    if not cleaned:
        raise UnsafeSQLError("SQL query is empty.")

    try:
        statements = [s for s in sqlglot.parse(cleaned, read="duckdb") if s is not None]
    except Exception as exc:
        raise UnsafeSQLError(f"Could not parse SQL: {exc}") from exc

    if len(statements) != 1:
        raise UnsafeSQLError(
            f"Expected exactly one SQL statement, found {len(statements)}."
        )

    statement = statements[0]
    if not isinstance(statement, (exp.Select, exp.SetOperation)):
        raise UnsafeSQLError(
            f"Only read-only SELECT queries are allowed, got: {type(statement).__name__}"
        )

    # Disallow SELECT ... INTO, locking clauses, and unbound parameters/placeholders.
    if next(statement.find_all(exp.Into), None) is not None:
        raise UnsafeSQLError("SELECT INTO statements are not allowed.")
    if next(statement.find_all(exp.Lock), None) is not None:
        raise UnsafeSQLError("Locking clauses are not allowed.")
    if next(statement.find_all((exp.Parameter, exp.Placeholder)), None) is not None:
        raise UnsafeSQLError("Unbound SQL parameters are not allowed.")

    # Reject disallowed table-valued functions and non-allowlisted relations.
    cte_names = _collect_cte_names(statement)
    for table in statement.find_all(exp.Table):
        if allowed_tables is ALLOWED_TABLES:
            _validate_table_ref(table, cte_names)
        else:
            if not isinstance(table.this, exp.Identifier):
                raise UnsafeSQLError("Table-valued functions are not allowed.")
            if table.catalog or (table.db and table.db.lower() not in ALLOWED_SCHEMAS):
                raise UnsafeSQLError(f"Disallowed schema/catalog in: {table.sql(dialect='duckdb')}")
            name = table.name.lower()
            if name not in {t.lower() for t in allowed_tables} and name not in cte_names:
                raise UnsafeSQLError(f"Table '{table.name}' is not allowed.")

    _validate_functions(statement)

    # Return canonicalized, readable SQL emitted by sqlglot so comments or
    # smuggled tokens cannot survive validation.
    return statement.sql(dialect="duckdb", pretty=True)
