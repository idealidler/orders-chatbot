"""Extracts mart schemas and descriptions from dbt's manifest.json so the
LLM prompt stays strictly grounded in dbt documentation (single source of truth)."""
from functools import lru_cache
import json

from .config import ALLOWED_TABLES, settings
from .db import get_date_coverage

MODEL_NODE_IDS: tuple[str, ...] = tuple(
    f"model.orders_chatbot.{table_name}" for table_name in sorted(ALLOWED_TABLES)
)


@lru_cache(maxsize=1)
def load_schema_context() -> str:
    """Format allowlisted mart metadata and live date coverage for the LLM prompt.

    Cached for the lifetime of the process since the manifest and database
    are static per deployment.
    """
    with open(settings.manifest_path, encoding="utf-8") as handle:
        manifest = json.load(handle)

    nodes = manifest.get("nodes", {})
    sections: list[str] = []

    for node_id in MODEL_NODE_IDS:
        node = nodes.get(node_id)
        if not node:
            continue
        lines = [
            f"Table: {node['name']}",
            f"Description: {node.get('description', '').strip()}",
            "Columns:",
        ]
        for col_name, col_meta in node.get("columns", {}).items():
            desc = col_meta.get("description", "").strip()
            lines.append(f"- {col_name}: {desc}")
        sections.append("\n".join(lines))

    if not sections:
        raise RuntimeError(
            f"No allowlisted dbt models found in {settings.manifest_path}."
        )

    sections.append(get_date_coverage())
    return "\n\n".join(sections)


def check_manifest_ready() -> tuple[bool, str | None]:
    """Quick readiness probe verifying manifest.json contains required models."""
    if not settings.manifest_path.exists():
        return False, "dbt manifest.json not found."
    try:
        with open(settings.manifest_path, encoding="utf-8") as handle:
            manifest = json.load(handle)
        nodes = manifest.get("nodes", {})
        missing = [nid for nid in MODEL_NODE_IDS if nid not in nodes]
        if missing:
            return False, f"Missing dbt model nodes: {missing}"
        return True, None
    except Exception as exc:
        return False, str(exc)
