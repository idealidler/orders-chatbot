import type { DataProfile } from "../api";
import { formatDateShort, int } from "./dashboard/helpers";

const examplePrompts = [
  "How did monthly revenue trend in 2025?",
  "Which products generate the most revenue?",
  "What share of revenue comes from each region?",
  "How much did revenue grow or decline year over year?",
];

export function DataSchemaPage({
  dataProfile,
  onSelectExample,
}: {
  dataProfile?: DataProfile | null;
  onSelectExample?: (question: string) => void;
}) {
  const lineItemLabel =
    dataProfile && dataProfile.total_line_items > 0
      ? `${int(dataProfile.total_line_items)} order line items`
      : "order line items";
  const customerLabel =
    dataProfile && dataProfile.total_customers > 0
      ? `${int(dataProfile.total_customers)} registered accounts`
      : "all registered accounts";
  const zeroOrderNote =
    dataProfile && dataProfile.zero_order_customers >= 0
      ? `False for accounts that have never placed an order (${int(dataProfile.zero_order_customers)} currently).`
      : "False for accounts that have never placed an order.";

  const columnGroups: { title: string; columns: [string, string][] }[] = [
    {
      title: "Order details (marts.obt_orders)",
      columns: [
        ["order_id", "Unique identifier for an order. Multiple line items share the same order_id."],
        ["order_date", "Date the order was placed. Used for all trend, year, and month filters."],
        ["order_status", "Current status: Processing, Completed, Cancelled, or Returned."],
        ["is_completed_order", "True when order_status is Completed (default filter for revenue and AOV)."],
      ],
    },
    {
      title: "Product and revenue (marts.obt_orders)",
      columns: [
        ["product_name", "Hardware SKU name on the line item."],
        ["category", "Electronics, Furniture, or Accessories."],
        ["price", "Unit price at time of sale, USD DECIMAL(10,2)."],
        ["quantity", "Units purchased on that line (integer)."],
        ["line_item_revenue", "Precomputed price × quantity, DECIMAL(12,2)."],
      ],
    },
    {
      title: "Customer summary (marts.dim_customers)",
      columns: [
        ["customer_id", `Unique ID across ${customerLabel}, including zero-order accounts.`],
        ["segment", "Enterprise, Mid-Market, or SMB."],
        ["region", "North America, Europe, Asia, or LATAM."],
        ["signup_date", "Date the account signed up."],
        ["has_placed_order", zeroOrderNote],
        ["total_orders", "All-time order count across all statuses (0 if none)."],
        ["completed_revenue", "All-time lifetime Completed revenue (never filtered by date)."],
      ],
    },
  ];

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
          Two analytics marts governed by dbt
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--muted)]">
          Queries run strictly against{" "}
          <code className="font-mono-sql rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-xs text-[var(--ink)]">
            obt_orders
          </code>{" "}
          ({lineItemLabel}) or{" "}
          <code className="font-mono-sql rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-xs text-[var(--ink)]">
            dim_customers
          </code>{" "}
          ({customerLabel}).
        </p>
        {dataProfile?.min_order_date && dataProfile?.max_order_date && (
          <p className="mt-2 text-[12.5px] text-[var(--muted)]">
            Live order dates span{" "}
            <strong className="font-semibold text-[var(--ink)]">
              {formatDateShort(dataProfile.min_order_date)}
            </strong>{" "}
            through{" "}
            <strong className="font-semibold text-[var(--ink)]">
              {formatDateShort(dataProfile.max_order_date)}
            </strong>
            .
          </p>
        )}
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--muted)]">
          Revenue defaults to <strong className="font-semibold text-[var(--ink)]">Completed orders only</strong>.
          Ask for gross revenue or a status breakdown to include Cancelled, Returned, or Processing orders.
        </p>
      </section>

      <section className="space-y-5">
        <h3 className="text-xs font-semibold text-[var(--muted)]">Available columns</h3>
        {columnGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 text-xs font-semibold text-[var(--ink)]">{group.title}</p>
            <div className="divide-y divide-[var(--border)] border border-[var(--border)]">
              {group.columns.map(([name, description], i) => (
                <div
                  key={name}
                  className={`flex flex-col gap-0.5 px-3.5 py-2.5 sm:flex-row sm:items-start sm:gap-3 ${
                    i % 2 === 0 ? "bg-[var(--surface)]" : "bg-[var(--surface-muted)]"
                  }`}
                >
                  <code className="font-mono-sql shrink-0 text-[11px] font-medium text-[var(--accent-ink)] sm:w-40">
                    {name}
                  </code>
                  <p className="text-xs leading-relaxed text-[var(--muted)]">{description}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-[var(--muted)]">Sample queries</h3>
        <div className="divide-y divide-[var(--border)] border border-[var(--border)]">
          {examplePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectExample?.(prompt)}
              className="block w-full bg-[var(--surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--accent-soft)] hover:text-[var(--accent-ink)]"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
