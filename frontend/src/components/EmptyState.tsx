import { ArrowUpRight, BarChart3, LineChart, PieChart, Users } from "lucide-react";
import type { DataProfile } from "../api";
import { formatDateShort, int } from "./dashboard/helpers";

const STARTER_PROMPTS = [
  {
    title: "Revenue trend",
    question: "How has revenue trended by year?",
    detail: "Completed totals by calendar year",
    icon: LineChart,
  },
  {
    title: "Category share",
    question: "What is our revenue share by product category?",
    detail: "Electronics, Furniture, and Accessories",
    icon: PieChart,
  },
  {
    title: "Top hardware SKUs",
    question: "Which products generate the most revenue?",
    detail: "Ranked across active workplace SKUs",
    icon: BarChart3,
  },
  {
    title: "Zero-order accounts",
    question: "Which registered customers have never placed an order?",
    detail: "Inactive accounts from dim_customers",
    icon: Users,
  },
];

export function EmptyState({
  dataProfile,
  onSelectExample,
  onOpenSchema,
}: {
  dataProfile?: DataProfile | null;
  onSelectExample: (question: string) => void;
  onOpenSchema: () => void;
}) {
  const coverageLine =
    dataProfile && dataProfile.total_orders > 0
      ? `Query ${int(dataProfile.total_orders)} orders, ${int(dataProfile.total_customers)} accounts, and ${dataProfile.total_products || 9} SKUs` +
        (dataProfile.min_order_date && dataProfile.max_order_date
          ? ` (${formatDateShort(dataProfile.min_order_date)} – ${formatDateShort(dataProfile.max_order_date)})`
          : "") +
        " using verified read-only SQL."
      : "Query the live Supabase Postgres warehouse using verified read-only SQL.";

  return (
    <div className="mx-auto w-full max-w-3xl py-8 sm:py-14">
      <div className="space-y-2">
        <h2 className="text-[26px] font-semibold leading-tight tracking-[-0.03em] text-[var(--ink)] sm:text-[30px]">
          Ask about orders, revenue, or accounts
        </h2>
        <p className="max-w-2xl text-[14px] leading-relaxed text-[var(--muted)]">
          {coverageLine} Revenue defaults to Completed orders only unless you ask for gross or a status breakdown.
        </p>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {STARTER_PROMPTS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.question}
              type="button"
              onClick={() => onSelectExample(item.question)}
              className="ui-card group flex flex-col items-start gap-2.5 p-4 text-left transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]"
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-secondary)] transition group-hover:border-[var(--accent)]/40 group-hover:bg-[var(--accent-soft)] group-hover:text-[var(--accent)]">
                  <Icon className="h-4 w-4" />
                </span>
                <ArrowUpRight className="h-4 w-4 text-[var(--muted)] opacity-0 transition group-hover:opacity-100" />
              </div>
              <div className="space-y-0.5">
                <div className="text-[13.5px] font-semibold text-[var(--ink)]">{item.question}</div>
                <div className="text-xs text-[var(--muted)]">{item.detail}</div>
              </div>
            </button>
          );
        })}
      </div>

      <p className="mt-5 text-xs text-[var(--muted)]">
        Want to inspect columns or metric definitions?{" "}
        <button
          type="button"
          onClick={onOpenSchema}
          className="font-medium text-[var(--accent-ink)] hover:underline"
        >
          Open Data & schema
        </button>
      </p>
    </div>
  );
}
