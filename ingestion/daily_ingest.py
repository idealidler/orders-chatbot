"""Daily synthetic order-stream generator appending into Supabase raw.*."""
from __future__ import annotations

import argparse
from datetime import date, datetime, time, timezone
import os
import random

from .db import connect, has_successful_run, track_run

SOURCE_NAME = "daily_simulator"

FIRST_NAMES = [
    "Alex", "Maya", "Noah", "Priya", "Liam", "Sofia", "Ethan", "Chloe",
    "Omar", "Hannah", "Lucas", "Nina", "Mateo", "Zoe", "Aarav", "Grace",
    "Daniel", "Elena", "Caleb", "Iris",
]
LAST_NAMES = [
    "Bennett", "Patel", "Brooks", "Garcia", "Kim", "Nair", "Foster", "Rivera",
    "Hayes", "Shah", "Carter", "Morales", "Chen", "Turner", "Kulkarni", "Reed",
    "Parker", "Santos", "Cooper", "Lin", "Mitchell", "Desai", "Collins", "Ward",
    "Murphy", "Ortiz", "Mehta", "Sullivan", "Flores", "Price",
]
SEGMENTS = ["Enterprise", "Mid-Market", "SMB"]
SEGMENT_WEIGHTS = [0.2, 0.35, 0.45]
REGIONS = ["North America", "Europe", "Asia", "LATAM"]
REGION_WEIGHTS = [0.45, 0.25, 0.2, 0.1]


def _max_numeric_id(cur, table: str, id_col: str) -> int:
    cur.execute(
        f"select coalesce(max(cast(split_part({id_col}, '-', 2) as integer)), 0) from {table}"
    )
    return int(cur.fetchone()[0])


def _rand_ts_on_date(rng: random.Random, run_date: date) -> datetime:
    t = time(
        hour=rng.randint(0, 23),
        minute=rng.randint(0, 59),
        second=rng.randint(0, 59),
    )
    return datetime.combine(run_date, t, tzinfo=timezone.utc)


def _write_github_output(key: str, value: str) -> None:
    """Append a key=value output when running inside GitHub Actions."""
    output_path = os.environ.get("GITHUB_OUTPUT", "").strip()
    if not output_path:
        return
    with open(output_path, "a", encoding="utf-8") as fh:
        fh.write(f"{key}={value}\n")


def run_daily(run_date: date, force: bool = False, seed: int | None = None) -> None:
    rng = random.Random(seed if seed is not None else run_date.toordinal())

    with connect() as conn:
        if not force and has_successful_run(conn, SOURCE_NAME, run_date):
            print(
                f"Skipping: {SOURCE_NAME} already succeeded for {run_date}. "
                "Pass --force to run again."
            )
            _write_github_output("skipped", "true")
            return

        with track_run(conn, SOURCE_NAME, run_date) as (batch_id, counts):
            with conn.cursor() as cur:
                next_customer_num = _max_numeric_id(cur, "raw.customers", "customer_id") + 1
                next_order_num = _max_numeric_id(cur, "raw.orders", "order_id") + 1
                next_item_num = _max_numeric_id(cur, "raw.order_items", "item_id") + 1

                cur.execute(
                    """
                    select product_id, product_name, category, list_price
                    from (
                        select distinct on (product_id)
                            product_id, product_name, category, list_price, is_active
                        from raw.products
                        order by product_id, source_updated_at desc, _raw_id desc
                    ) latest_products
                    where is_active
                    order by product_id
                    """
                )
                catalog = cur.fetchall()
                if not catalog:
                    raise RuntimeError("No active products found in raw.products.")

                cur.execute("select distinct customer_id from raw.customers")
                customer_ids = [row[0] for row in cur.fetchall()]

                # Latest state per order so we can emit realistic status updates
                cur.execute(
                    """
                    select order_id, customer_id, order_date, status, source_updated_at
                    from (
                        select distinct on (order_id)
                            order_id, customer_id, order_date, status, source_updated_at
                        from raw.orders
                        order by order_id, source_updated_at desc, _raw_id desc
                    ) latest
                    where status = 'Processing'
                    order by order_date asc
                    """
                )
                processing_orders = cur.fetchall()

                # 1. New customers (1-4/day)
                new_customers = []
                num_new_customers = rng.randint(1, 4)
                for _ in range(num_new_customers):
                    cid = f"C-{next_customer_num:04d}"
                    next_customer_num += 1
                    customer_ids.append(cid)
                    new_customers.append((
                        cid,
                        f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}",
                        rng.choices(SEGMENTS, weights=SEGMENT_WEIGHTS, k=1)[0],
                        rng.choices(REGIONS, weights=REGION_WEIGHTS, k=1)[0],
                        run_date,
                        _rand_ts_on_date(rng, run_date),
                        SOURCE_NAME,
                        batch_id,
                    ))

                # 2. Status updates for older Processing orders (append-only change rows!)
                order_rows = []
                num_updates = min(len(processing_orders), rng.randint(2, 6))
                if num_updates > 0:
                    chosen = rng.sample(processing_orders, k=num_updates)
                    for order_id, customer_id, order_date, _old_status, old_ts in chosen:
                        new_status = rng.choices(
                            ["Completed", "Returned", "Cancelled"],
                            weights=[0.78, 0.14, 0.08],
                            k=1,
                        )[0]
                        updated_ts = max(_rand_ts_on_date(rng, run_date), old_ts)
                        order_rows.append((
                            order_id,
                            customer_id,
                            order_date,
                            new_status,
                            updated_ts,
                            SOURCE_NAME,
                            batch_id,
                        ))

                # 3. New orders + 1-5 line items per order (5-15/day)
                order_item_rows = []
                num_new_orders = rng.randint(5, 15)
                for _ in range(num_new_orders):
                    oid = f"O-{next_order_num:05d}"
                    next_order_num += 1
                    cid = rng.choice(customer_ids)
                    order_ts = _rand_ts_on_date(rng, run_date)
                    initial_status = rng.choices(
                        ["Processing", "Completed", "Cancelled"],
                        weights=[0.65, 0.28, 0.07],
                        k=1,
                    )[0]
                    order_rows.append((
                        oid,
                        cid,
                        run_date,
                        initial_status,
                        order_ts,
                        SOURCE_NAME,
                        batch_id,
                    ))

                    for _ in range(rng.randint(1, 5)):
                        iid = f"I-{next_item_num:06d}"
                        next_item_num += 1
                        product_id, product_name, category, price = rng.choice(catalog)
                        quantity = rng.randint(1, 4)
                        order_item_rows.append((
                            iid,
                            oid,
                            product_id,
                            product_name,
                            category,
                            price,
                            quantity,
                            order_ts,
                            SOURCE_NAME,
                            batch_id,
                        ))

                if new_customers:
                    with cur.copy(
                        """
                        copy raw.customers (
                            customer_id, customer_name, segment, region, signup_date,
                            source_updated_at, _source_system, _batch_id
                        ) from stdin
                        """
                    ) as copy:
                        for row in new_customers:
                            copy.write_row(row)

                if order_rows:
                    with cur.copy(
                        """
                        copy raw.orders (
                            order_id, customer_id, order_date, status,
                            source_updated_at, _source_system, _batch_id
                        ) from stdin
                        """
                    ) as copy:
                        for row in order_rows:
                            copy.write_row(row)

                if order_item_rows:
                    with cur.copy(
                        """
                        copy raw.order_items (
                            item_id, order_id, product_id, product_name, category, price, quantity,
                            source_updated_at, _source_system, _batch_id
                        ) from stdin
                        """
                    ) as copy:
                        for row in order_item_rows:
                            copy.write_row(row)

                counts["customers"] = len(new_customers)
                counts["orders"] = len(order_rows)
                counts["order_items"] = len(order_item_rows)

        print(
            f"Daily ingest complete ({run_date}, batch={batch_id}): "
            f"new_customers={counts['customers']}, "
            f"order_events={counts['orders']} (incl. {num_updates} status updates), "
            f"order_items={counts['order_items']}"
        )
        _write_github_output("skipped", "false")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate and ingest a daily synthetic batch.")
    parser.add_argument(
        "--run-date",
        type=date.fromisoformat,
        default=datetime.now(timezone.utc).date(),
        help="Target date in YYYY-MM-DD (default: today UTC).",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Allow re-running a date that already succeeded.",
    )
    parser.add_argument(
        "--seed",
        type=int,
        default=None,
        help="Optional random seed for reproducible output.",
    )
    args = parser.parse_args()
    run_daily(run_date=args.run_date, force=args.force, seed=args.seed)


if __name__ == "__main__":
    main()
