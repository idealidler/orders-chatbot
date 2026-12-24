"""AST-based allowlist validator for LLM-generated PostgreSQL SQL.

Only a single read-only query (SELECT or set operation such as UNION /
INTERSECT / EXCEPT, optionally with CTEs) referencing allowlisted mart
tables is permitted. Table-returning functions, system catalogs, DDL/DML,
INTO clauses, locking clauses, and multi-statement inputs are rejected
unconditionally.
"""
import re

import sqlglot
from sqlglot import exp

from .config import ALLOWED_SCHEMAS, ALLOWED_TABLES

# Defense-in-depth blocklist for scalar/table functions that inspect server
# state, access files/network, sleep, or execute nested SQL.
BLOCKED_FUNCTIONS: frozenset[str] = frozenset(
    {
        "current_setting",
        "set_config",
        "current_user",
        "session_user",
        "current_role",
        "current_database",
        "current_schema",
        "current_schemas",
        "current_version",
        "version",
        "inet_server_addr",
        "inet_client_addr",
        "query_to_xml",
        "query_to_xml_and_xmlschema",
        "table_to_xml",
        "database_to_xml",
        "copy",
        "read_csv",
        "read_csv_auto",
        "read_parquet",
        "read_json",
        "getenv",
        "http_get",
        "http_post",
    }
)

BLOCKED_FUNCTION_PREFIXES: tuple[str, ...] = (
    "pg_",
    "lo_",
    "dblink",
    "duckdb_",
    "pragma_",
)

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
    # Reject table-valued function calls wrapped inside a FROM/JOIN Table node.
    if not isinstance(table.this, exp.Identifier):
        raise UnsafeSQLError(
            f"Table-valued function or dynamic source is not allowed: {table.sql(dialect='postgres')}"
        )

    if table.catalog:
        raise UnsafeSQLError(f"Cross-catalog references are not allowed: {table.sql(dialect='postgres')}")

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
            names = {(func.name or "").lower()}
        else:
            names = {(func.sql_name() or "").lower(), (func.key or "").lower()}
        for name in names:
            if name in BLOCKED_FUNCTIONS or name.startswith(BLOCKED_FUNCTION_PREFIXES):
                raise UnsafeSQLError(f"Function '{name}' is not allowed.")


def validate_select_only(
    sql: str,
    allowed_tables: frozenset[str] = ALLOWED_TABLES,
) -> str:
    """Validate and normalize `sql` to a single safe read-only PostgreSQL query.

    Raises UnsafeSQLError on any violation.
    """
    cleaned = _strip_code_fences(sql)
    if not cleaned:
        raise UnsafeSQLError("SQL query is empty.")

    try:
        statements = [s for s in sqlglot.parse(cleaned, read="postgres") if s is not None]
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
                raise UnsafeSQLError(f"Disallowed schema/catalog in: {table.sql(dialect='postgres')}")
            name = table.name.lower()
            if name not in {t.lower() for t in allowed_tables} and name not in cte_names:
                raise UnsafeSQLError(f"Table '{table.name}' is not allowed.")

    _validate_functions(statement)

    # Return canonicalized, readable SQL emitted by sqlglot so comments or
    # smuggled tokens cannot survive validation.
    return statement.sql(dialect="postgres", pretty=True)
