"""One-time historical backfill from orders_chatbot/seeds/*.csv into Supabase raw.*."""
from __future__ import annotations

import argparse
import csv
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from .db import REPO_ROOT, connect, has_successful_run, track_run

SEEDS_DIR = REPO_ROOT / "orders_chatbot" / "seeds"
SOURCE_NAME = "legacy_csv_backfill"


def _date_to_utc(value: str) -> datetime:
    d = date.fromisoformat(value)
    return datetime(d.year, d.month, d.day, 12, 0, tzinfo=timezone.utc)


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def run_backfill(force: bool = False) -> None:
    customers = _read_csv(SEEDS_DIR / "raw_customers.csv")
    products = _read_csv(SEEDS_DIR / "raw_products.csv")
    orders = _read_csv(SEEDS_DIR / "raw_orders.csv")
    order_items = _read_csv(SEEDS_DIR / "raw_order_items.csv")

    product_id_by_name = {row["product_name"]: row["product_id"] for row in products}

    order_date_by_id = {row["order_id"]: row["order_date"] for row in orders}
    run_date = max(date.fromisoformat(r["order_date"]) for r in orders)

    with connect() as conn:
        if not force and has_successful_run(conn, SOURCE_NAME, run_date):
            print(
                f"Skipping: {SOURCE_NAME} already succeeded for {run_date}. "
                "Pass --force to run again."
            )
            return

        with track_run(conn, SOURCE_NAME, run_date) as (batch_id, counts):
            with conn.cursor() as cur:
                with cur.copy(
                    """
                    copy raw.customers (
                        customer_id, customer_name, segment, region, signup_date,
                        source_updated_at, _source_system, _batch_id
                    ) from stdin
                    """
                ) as copy:
                    for r in customers:
                        copy.write_row((
                            r["customer_id"],
                            r["customer_name"],
                            r["segment"],
                            r["region"],
                            date.fromisoformat(r["signup_date"]),
                            _date_to_utc(r["signup_date"]),
                            SOURCE_NAME,
                            batch_id,
                        ))
                counts["customers"] = len(customers)

                with cur.copy(
                    """
                    copy raw.orders (
                        order_id, customer_id, order_date, status,
                        source_updated_at, _source_system, _batch_id
                    ) from stdin
                    """
                ) as copy:
                    for r in orders:
                        copy.write_row((
                            r["order_id"],
                            r["customer_id"],
                            date.fromisoformat(r["order_date"]),
                            r["status"],
                            _date_to_utc(r["order_date"]),
                            SOURCE_NAME,
                            batch_id,
                        ))
                counts["orders"] = len(orders)

                with cur.copy(
                    """
                    copy raw.order_items (
                        item_id, order_id, product_id, product_name, category, price, quantity,
                        source_updated_at, _source_system, _batch_id
                    ) from stdin
                    """
                ) as copy:
                    for r in order_items:
                        order_dt = order_date_by_id[r["order_id"]]
                        copy.write_row((
                            r["item_id"],
                            r["order_id"],
                            product_id_by_name[r["product_name"]],
                            r["product_name"],
                            r["category"],
                            Decimal(r["price"]),
                            int(r["quantity"]),
                            _date_to_utc(order_dt),
                            SOURCE_NAME,
                            batch_id,
                        ))
                counts["order_items"] = len(order_items)

        print(
            f"Backfill complete ({SOURCE_NAME}, batch={batch_id}): "
            f"customers={counts['customers']}, "
            f"orders={counts['orders']}, "
            f"order_items={counts['order_items']}"
        )


def main() -> None:
    parser = argparse.ArgumentParser(description="Backfill legacy CSV seeds into raw.*")
    parser.add_argument(
        "--force",
        action="store_true",
        help="Run even if a successful backfill already exists.",
    )
    args = parser.parse_args()
    run_backfill(force=args.force)


if __name__ == "__main__":
    main()
