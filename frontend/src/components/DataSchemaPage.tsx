const columnGroups: { title: string; columns: [string, string][] }[] = [
  {
    title: "Order details (obt_orders)",
    columns: [
      ["order_id", "Unique identifier for a customer order. Multiple line items share the same order_id."],
      ["order_date", "Date the order was placed. Used for all trend, year, and month questions."],
      ["order_status", "Current status: Processing, Completed, Cancelled, or Returned."],
      ["is_completed_order", "True when order_status is Completed — default filter for revenue and AOV."],
    ],
  },
  {
    title: "Product & revenue (obt_orders)",
    columns: [
      ["product_name", "Product name on the line item."],
      ["category", "Electronics, Furniture, or Accessories."],
      ["price", "Unit price at sale time (DECIMAL(10,2))."],
      ["quantity", "Units purchased on that line (integer)."],
      ["line_item_revenue", "Precomputed price × quantity (DECIMAL(12,2))."],
    ],
  },
  {
    title: "Customer summary (dim_customers)",
    columns: [
      ["customer_id", "Unique ID across all 500 registered customers, including inactive accounts."],
      ["segment", "Enterprise, Mid-Market, or SMB."],
      ["region", "North America, Europe, Asia, or LATAM."],
      ["signup_date", "Date the customer signed up."],
      ["has_placed_order", "False for customers who have never placed an order (4 accounts)."],
      ["total_orders", "All-time order count across all statuses (0 if none)."],
      ["completed_revenue", "All-time lifetime Completed revenue (never filtered by date)."],
    ],
  },
];

const examplePrompts = [
  "How did monthly revenue trend in 2025?",
  "Which products generate the most revenue?",
  "What share of revenue comes from each region?",
  "How much did revenue grow or decline year over year?",
];

export function DataSchemaPage({ onSelectExample }: { onSelectExample?: (question: string) => void }) {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
          Two analytics marts grounded in dbt
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          Every answer queries either <code className="font-mono-sql rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-xs text-[var(--ink)]">obt_orders</code>{" "}
          (7,407 order line items) or <code className="font-mono-sql rounded bg-[var(--surface-subtle)] px-1 py-0.5 text-xs text-[var(--ink)]">dim_customers</code>{" "}
          (500 registered customers, including zero-order accounts).
        </p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          Revenue defaults to <strong className="font-semibold text-[var(--ink)]">Completed orders only</strong>. Ask for{" "}
          <em>gross revenue</em> or a status breakdown to include Cancelled, Returned, or Processing orders.
        </p>
      </section>

      <section className="space-y-5">
        <h3 className="text-xs font-semibold text-[var(--muted)]">Available columns</h3>
        {columnGroups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 text-xs font-semibold text-[var(--ink)]">{group.title}</p>
            <div className="overflow-hidden rounded-lg border border-[var(--border)]">
              {group.columns.map(([name, description], i) => (
                <div
                  key={name}
                  className={`flex flex-col gap-0.5 px-3.5 py-2.5 sm:flex-row sm:items-start sm:gap-3 ${
                    i % 2 === 0 ? "bg-[var(--surface)]" : "bg-[var(--surface-subtle)]/45"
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
        <h3 className="mb-2 text-xs font-semibold text-[var(--muted)]">Try a question</h3>
        <div className="flex flex-col gap-1.5">
          {examplePrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => onSelectExample?.(prompt)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-left text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/40 hover:text-[var(--accent-ink)]"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
