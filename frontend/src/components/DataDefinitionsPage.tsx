import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

type KpiDefinition = {
  term: string;
  summary: string;
  formula: string;
  sql: string;
  source: string;
  location: string;
};

const RAW_DEFINITIONS: KpiDefinition[] = [
  {
    term: "Active %",
    summary: "Share of registered accounts with at least one order.",
    formula: "Active accounts ÷ Registered accounts × 100",
    sql: "(active_customers / total_customers) * 100",
    source: "core.dim_customers, core.fct_orders",
    location: "Segment matrix",
  },
  {
    term: "Active accounts",
    summary: "Unique customers who placed at least one order (any status).",
    formula: "Count of distinct ordering customers",
    sql: "COUNT(DISTINCT customer_id) FROM filtered_orders",
    source: "core.fct_orders",
    location: "KPI card, Reconciliation",
  },
  {
    term: "Average order value (AOV)",
    summary: "Average dollar value of each Completed order.",
    formula: "Completed revenue ÷ Completed orders",
    sql: "completed_revenue / NULLIF(completed_orders, 0)",
    source: "marts.obt_orders",
    location: "KPI card, Trend, Annual, Matrix",
  },
  {
    term: "Cancel / return rate",
    summary: "Share of all orders that were Cancelled or Returned.",
    formula: "(Cancelled + Returned orders) ÷ Total orders × 100",
    sql: "((cancelled_orders + returned_orders) / NULLIF(total_orders, 0)) * 100",
    source: "core.fct_orders",
    location: "KPI card, Tooltip, Annual",
  },
  {
    term: "Cancelled orders",
    summary: "Orders with latest status set to Cancelled.",
    formula: "Count of Cancelled orders",
    sql: "COUNT(DISTINCT order_id) WHERE order_status = 'Cancelled'",
    source: "core.fct_orders",
    location: "KPI card, Reconciliation",
  },
  {
    term: "Cancelled revenue",
    summary: "Order value from Cancelled orders. Excluded from Completed revenue.",
    formula: "Sum of order value for Cancelled orders",
    sql: "SUM(order_total_amount) WHERE order_status = 'Cancelled'",
    source: "core.fct_orders",
    location: "KPI card, Reconciliation",
  },
  {
    term: "Completed orders",
    summary: "Orders with latest status set to Completed.",
    formula: "Count of Completed orders",
    sql: "COUNT(DISTINCT order_id) WHERE order_status = 'Completed'",
    source: "marts.obt_orders",
    location: "KPI card, Reconciliation, Tables",
  },
  {
    term: "Completed revenue",
    summary: "Official recognized revenue from Completed orders only.",
    formula: "Sum of line-item value for Completed orders",
    sql: "SUM(line_item_revenue) WHERE is_completed_order = true",
    source: "core.fct_orders, core.fct_order_items",
    location: "KPI card, Trend, All breakdowns",
  },
  {
    term: "Completion rate",
    summary: "Share of all orders that reached Completed status.",
    formula: "Completed orders ÷ Total orders × 100",
    sql: "(completed_orders / NULLIF(total_orders, 0)) * 100",
    source: "core.fct_orders",
    location: "Total orders card",
  },
  {
    term: "Gross order value",
    summary: "Combined value of orders across every status.",
    formula: "Completed + Returned + Cancelled + Processing value",
    sql: "SUM(order_total_amount)",
    source: "core.fct_orders",
    location: "Total orders, Trend, Reconciliation",
  },
  {
    term: "Gross realization (Net %)",
    summary: "Share of gross order value realized as Completed revenue.",
    formula: "Completed revenue ÷ Gross order value × 100",
    sql: "(completed_revenue / NULLIF(gross_revenue, 0)) * 100",
    source: "Derived metric",
    location: "KPI badge, Product, Annual",
  },
  {
    term: "List price",
    summary: "Catalog unit selling price in USD for each SKU.",
    formula: "Product catalog price",
    sql: "core.dim_products.list_price",
    source: "core.dim_products",
    location: "Product table",
  },
  {
    term: "Open orders (Processing)",
    summary: "Orders still in Processing and not yet finalized.",
    formula: "Count of Processing orders",
    sql: "COUNT(DISTINCT order_id) WHERE order_status = 'Processing'",
    source: "core.fct_orders",
    location: "KPI badge, Reconciliation",
  },
  {
    term: "Processing revenue",
    summary: "Value of open Processing orders. Not yet counted as revenue.",
    formula: "Sum of order value for Processing orders",
    sql: "SUM(order_total_amount) WHERE order_status = 'Processing'",
    source: "core.fct_orders",
    location: "Reconciliation",
  },
  {
    term: "Registered accounts",
    summary: "All customer records, including accounts with zero orders.",
    formula: "Total rows in customer directory",
    sql: "COUNT(*) FROM dim_customers",
    source: "marts.dim_customers",
    location: "AOV card, Reconciliation, Sidebar",
  },
  {
    term: "Return rate",
    summary: "Share of orders returned. Product rows flag 12%+ in amber.",
    formula: "Returned orders ÷ Total orders × 100",
    sql: "(returned_orders / NULLIF(total_orders, 0)) * 100",
    source: "core.fct_orders",
    location: "KPI badge, Product table",
  },
  {
    term: "Returned orders",
    summary: "Orders with latest status set to Returned.",
    formula: "Count of Returned orders",
    sql: "COUNT(DISTINCT order_id) WHERE order_status = 'Returned'",
    source: "core.fct_orders",
    location: "KPI card, Reconciliation",
  },
  {
    term: "Returned revenue",
    summary: "Order value reversed by returns. Excluded from Completed revenue.",
    formula: "Sum of order value for Returned orders",
    sql: "SUM(order_total_amount) WHERE order_status = 'Returned'",
    source: "core.fct_orders",
    location: "KPI card, Reconciliation, Product",
  },
  {
    term: "Rev / acct",
    summary: "Completed revenue per registered account in a segment and region.",
    formula: "Completed revenue ÷ Registered accounts",
    sql: "completed_revenue / NULLIF(total_customers, 0)",
    source: "core.dim_customers, core.fct_orders",
    location: "Segment matrix",
  },
  {
    term: "Revenue share",
    summary: "A category or product's percentage of total Completed revenue.",
    formula: "Item revenue ÷ Total Completed revenue × 100",
    sql: "(slice_completed_revenue / NULLIF(SUM(slice_completed_revenue) OVER (), 0)) * 100",
    source: "core.fct_order_items, core.dim_products",
    location: "Category, Product table",
  },
  {
    term: "Total orders",
    summary: "Distinct orders across all statuses (never line-item counts).",
    formula: "Count of distinct order IDs",
    sql: "COUNT(DISTINCT order_id)",
    source: "marts.obt_orders",
    location: "KPI card, Trend, Annual, Sidebar",
  },
  {
    term: "Unit share",
    summary: "A category's percentage of total Completed units sold.",
    formula: "Category units ÷ Total Completed units × 100",
    sql: "(category_units_sold / NULLIF(total_units_sold, 0)) * 100",
    source: "core.fct_order_items, core.dim_products",
    location: "Category breakdown",
  },
  {
    term: "Units sold",
    summary: "Total item quantities across Completed orders only.",
    formula: "Sum of quantity for Completed orders",
    sql: "SUM(quantity) WHERE order_status = 'Completed'",
    source: "core.fct_order_items",
    location: "KPI card, Category, Product",
  },
  {
    term: "YoY change",
    summary: "Percent change vs prior year using matching active months only.",
    formula: "(Current period ÷ Prior period − 1) × 100",
    sql: "((current_rev - prior_rev) / NULLIF(prior_rev, 0)) * 100",
    source: "core.fct_orders",
    location: "Annual rollup",
  },
  {
    term: "Zero-order accounts",
    summary: "Registered accounts with no orders in the active slice.",
    formula: "Registered accounts − Active accounts",
    sql: "total_customers - active_customers",
    source: "marts.dim_customers",
    location: "Reconciliation footer",
  },
];

const DEFINITIONS = [...RAW_DEFINITIONS].sort((a, b) =>
  a.term.localeCompare(b.term, undefined, { sensitivity: "base" }),
);

export function DataDefinitionsPage() {
  const [query, setQuery] = useState("");
  const [expandedTerm, setExpandedTerm] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? DEFINITIONS.filter(
          (item) =>
            item.term.toLowerCase().includes(q) ||
            item.summary.toLowerCase().includes(q) ||
            item.formula.toLowerCase().includes(q) ||
            item.location.toLowerCase().includes(q),
        )
      : DEFINITIONS;

    const map = new Map<string, KpiDefinition[]>();
    for (const item of list) {
      const letter = item.term[0].toUpperCase();
      if (!map.has(letter)) map.set(letter, []);
      map.get(letter)!.push(item);
    }
    return { total: list.length, entries: Array.from(map.entries()) };
  }, [query]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
          Data definitions
        </h2>
        <p className="text-[13px] text-[var(--muted)]">
          {DEFINITIONS.length} metrics, sorted A to Z. Click any card for the exact SQL.
        </p>
      </div>

      <label className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--muted)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter metrics..."
          className="h-9 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] pl-9 pr-3 text-[13px] text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus-visible:outline-none"
        />
      </label>

      {grouped.total === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-8 text-center text-xs text-[var(--muted)]">
          No metrics match &ldquo;{query}&rdquo;.
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.entries.map(([letter, items]) => (
            <section key={letter} aria-label={`Metrics starting with ${letter}`} className="space-y-2.5">
              <h3 className="px-0.5 text-xs font-semibold text-[var(--muted)]">{letter}</h3>

              <div className="space-y-2.5">
                {items.map((item) => {
                  const open = expandedTerm === item.term;
                  return (
                    <div
                      key={item.term}
                      className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] transition hover:border-[var(--border-strong)]"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedTerm(open ? null : item.term)}
                        aria-expanded={open}
                        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[13.5px] font-semibold text-[var(--ink)]">
                              {item.term}
                            </span>
                            <span className="text-[11px] text-[var(--muted)]">
                              {item.location}
                            </span>
                          </div>
                          <p className="text-[12.5px] text-[var(--ink-secondary)]">
                            {item.summary}
                          </p>
                          <p className="text-[11.5px] font-medium text-[var(--muted)]">
                            {item.formula}
                          </p>
                        </div>

                        <ChevronDown
                          className={`mt-1 h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${
                            open ? "rotate-180" : ""
                          }`}
                        />
                      </button>

                      {open && (
                        <div className="border-t border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-[11px]">
                          <div className="text-[var(--muted)]">SQL logic</div>
                          <code className="font-mono-sql mt-0.5 block break-words text-[var(--ink)]">
                            {item.sql}
                          </code>
                          <div className="mt-2 text-[var(--muted)]">
                            Source: <span className="text-[var(--ink-secondary)]">{item.source}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
