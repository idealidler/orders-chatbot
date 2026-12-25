import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Calendar,
  RefreshCw,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import {
  fetchDashboardMetrics,
  type DashboardFilters,
  type DashboardMetrics,
} from "../api";
import { CategoryMix } from "./dashboard/CategoryMix";
import {
  formatDateShort,
  int,
  money,
  moneyCompact,
  pct,
} from "./dashboard/helpers";
import { LedgerTableCard } from "./dashboard/LedgerTableCard";
import { MonthlyTrendSection } from "./dashboard/MonthlyTrendSection";
import { RevenueBridge } from "./dashboard/RevenueBridge";

export function DashboardPage({
  onAskQuestion,
  onMetricsLoaded,
  autoRefresh,
  onToggleAutoRefresh,
}: {
  onAskQuestion: (question: string) => void;
  onMetricsLoaded?: (metrics: DashboardMetrics) => void;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
}) {
  const [filters, setFilters] = useState<DashboardFilters>({});
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      if (opts?.silent) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await fetchDashboardMetrics(filters, controller.signal);
        setData(res);
        if (!filters.year && !filters.segment && !filters.region && !filters.category) {
          onMetricsLoaded?.(res);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Could not load live metrics.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [filters, onMetricsLoaded],
  );

  useEffect(() => {
    void load({ silent: Boolean(data) });
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void load({ silent: true });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, load]);

  const activeFilterEntries: { key: keyof DashboardFilters; label: string; value: string }[] = [];
  if (filters.year) activeFilterEntries.push({ key: "year", label: "Year", value: String(filters.year) });
  if (filters.segment) activeFilterEntries.push({ key: "segment", label: "Segment", value: filters.segment });
  if (filters.region) activeFilterEntries.push({ key: "region", label: "Region", value: filters.region });
  if (filters.category) activeFilterEntries.push({ key: "category", label: "Category", value: filters.category });
  const hasFilters = activeFilterEntries.length > 0;

  function toggleSegmentRegion(segment: string, region: string) {
    setFilters((prev) => {
      const same = prev.segment === segment && prev.region === region;
      return { ...prev, segment: same ? null : segment, region: same ? null : region };
    });
  }

  function toggleCategory(category: string) {
    setFilters((prev) => ({
      ...prev,
      category: prev.category === category ? null : category,
    }));
  }

  const realizationPct =
    data && data.kpi.gross_revenue > 0
      ? (Number(data.kpi.total_revenue) / Number(data.kpi.gross_revenue)) * 100
      : null;

  const completionRatePct =
    data && data.kpi.total_orders > 0
      ? (Number(data.kpi.completed_orders) / Number(data.kpi.total_orders)) * 100
      : null;

  const returnRatePct =
    data && data.kpi.total_orders > 0
      ? (Number(data.kpi.returned_orders) / Number(data.kpi.total_orders)) * 100
      : null;

  const rangeLabel =
    data?.kpi.min_order_date && data?.kpi.max_order_date
      ? `${formatDateShort(data.kpi.min_order_date)} – ${formatDateShort(data.kpi.max_order_date)}`
      : null;

  const scopeLabel = hasFilters
    ? activeFilterEntries.map((f) => f.value).join(" · ")
    : "All years & segments";

  return (
    <div className="mx-auto w-full max-w-[1380px] space-y-5 px-4 pb-12 pt-5 sm:px-6 lg:px-7">
      {/* Row 1: Informational coverage metadata + pinned live status & refresh (never shifts on filter change) */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2 text-[13px] text-[var(--muted)]">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            Data range:{" "}
            <span className="font-medium tabular-nums text-[var(--ink-secondary)]">
              {rangeLabel ?? "Loading..."}
            </span>
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onToggleAutoRefresh}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] transition hover:text-[var(--ink)]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                autoRefresh ? "bg-[var(--positive)]" : "bg-[var(--border-strong)]"
              }`}
            />
            {autoRefresh ? "Live · 60s" : "Paused"}
          </button>
          <button
            type="button"
            onClick={() => void load({ silent: true })}
            disabled={refreshing || loading}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--surface-subtle)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Row 2: Dedicated grouped Filters bar */}
      <div
        role="region"
        aria-label="Dashboard filters"
        className="ui-card flex flex-col gap-3 px-3.5 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-medium text-[var(--muted)]">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
          </span>
          <span className="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />
          <FilterSelect
            label="Year"
            value={filters.year ? String(filters.year) : ""}
            onChange={(val) => setFilters((p) => ({ ...p, year: val ? Number(val) : null }))}
            options={(data?.options.years ?? []).map((y) => ({ value: String(y), label: String(y) }))}
          />
          <FilterSelect
            label="Segment"
            value={filters.segment ?? ""}
            onChange={(val) => setFilters((p) => ({ ...p, segment: val || null }))}
            options={(data?.options.segments ?? []).map((s) => ({ value: s, label: s }))}
          />
          <FilterSelect
            label="Region"
            value={filters.region ?? ""}
            onChange={(val) => setFilters((p) => ({ ...p, region: val || null }))}
            options={(data?.options.regions ?? []).map((r) => ({ value: r, label: r }))}
          />
          <FilterSelect
            label="Category"
            value={filters.category ?? ""}
            onChange={(val) => setFilters((p) => ({ ...p, category: val || null }))}
            options={(data?.options.categories ?? []).map((c) => ({ value: c, label: c }))}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasFilters ? (
            <>
              <div className="flex flex-wrap items-center gap-1.5">
                {activeFilterEntries.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilters((p) => ({ ...p, [f.key]: null }))}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 text-[11.5px] font-medium text-[var(--ink)] transition hover:border-[var(--border-strong)]"
                  >
                    <span className="font-normal text-[var(--muted)]">{f.label}:</span>
                    {f.value}
                    <X className="h-3 w-3 text-[var(--muted)]" />
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFilters({})}
                className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
              >
                Reset
              </button>
            </>
          ) : (
            <span className="text-xs text-[var(--muted)]">Showing all orders</span>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--danger)]/35 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg border border-[var(--danger)]/40 bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--danger)]"
          >
            Retry
          </button>
        </div>
      )}

      {loading && !data ? (
        <DashboardSkeleton />
      ) : data ? (
        <div className={`space-y-5 transition-opacity ${refreshing ? "opacity-75" : "opacity-100"}`}>
          {/* 4 Consistent KPI Cards — all computed strictly over the active filter slice */}
          <section
            aria-label="Key metrics"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            <KpiSummaryCard
              label="Completed revenue"
              value={money(data.kpi.total_revenue)}
              badge={{ text: `${pct(realizationPct)} of gross`, tone: "neutral" }}
              headline={`${int(data.kpi.completed_orders)} completed orders`}
              sub={`${int(data.kpi.units_sold)} units · ${scopeLabel}`}
              footerIcon={TrendingUp}
            />

            <KpiSummaryCard
              label="Total orders"
              value={int(data.kpi.total_orders)}
              badge={{ text: `${int(data.kpi.processing_orders)} open`, tone: "neutral" }}
              headline={`${pct(completionRatePct)} completion rate`}
              sub={`${money(data.kpi.gross_revenue)} gross order value`}
              footerIcon={ShoppingBag}
            />

            <KpiSummaryCard
              label="Average order value"
              value={money(data.kpi.average_order_value, 2)}
              badge={{ text: "Completed only", tone: "neutral" }}
              headline="Completed rev. per order"
              sub={`${int(data.kpi.active_customers)} active of ${int(data.kpi.total_customers)} accounts`}
              footerIcon={Users}
            />

            <KpiSummaryCard
              label="Cancel / return rate"
              value={pct(data.kpi.cancel_return_rate_pct)}
              badge={{
                text: returnRatePct !== null ? `${pct(returnRatePct)} returned` : "—",
                tone: (data.kpi.cancel_return_rate_pct ?? 0) >= 18 ? "warn" : "neutral",
              }}
              headline={`${int(data.kpi.returned_orders)} returned · ${int(data.kpi.cancelled_orders)} cancelled`}
              sub={`${moneyCompact(data.kpi.returned_revenue)} reversed · ${moneyCompact(data.kpi.cancelled_revenue)} voided`}
              footerIcon={AlertTriangle}
            />
          </section>

          {/* Hero Recharts Area / Bar Trend Card */}
          <MonthlyTrendSection
            rows={data.monthly}
            dataProfile={data.data_profile}
            maxOrderDate={data.kpi.max_order_date}
            onSelectYear={(year) =>
              setFilters((p) => ({ ...p, year: p.year === year ? null : year }))
            }
          />

          {/* 7 / 5 Grid: Recharts Reconciliation + Tremor Category BarList */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <RevenueBridge kpi={data.kpi} />
            </div>
            <div className="lg:col-span-5">
              <CategoryMix
                rows={data.by_category}
                selectedCategory={filters.category ?? null}
                onSelectCategory={toggleCategory}
              />
            </div>
          </div>

          {/* shadcn/ui Tabbed Data Table (Products / Annual rollup / Segment Matrix) */}
          <LedgerTableCard
            products={data.by_product ?? []}
            monthly={data.monthly}
            dataProfile={data.data_profile}
            maxOrderDate={data.kpi.max_order_date}
            matrixRows={data.by_segment_region}
            selectedYear={filters.year ?? null}
            selectedSegment={filters.segment ?? null}
            selectedRegion={filters.region ?? null}
            onSelectYear={(year) => setFilters((p) => ({ ...p, year }))}
            onToggleMatrixCell={toggleSegmentRegion}
            onClearMatrix={() => setFilters((p) => ({ ...p, segment: null, region: null }))}
            onAskQuestion={onAskQuestion}
          />

          {/* Structured follow-up prompts grid */}
          <section aria-label="Follow-up SQL questions" className="ui-card overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5 sm:px-6">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
                  Ask follow-up questions in SQL chat
                </h2>
              </div>
              <span className="hidden text-xs text-[var(--muted)] sm:inline">
                Runs read-only SQL against the same marts
              </span>
            </div>

            <div className="grid grid-cols-1 divide-y divide-[var(--border)] md:grid-cols-3 md:divide-x md:divide-y-0">
              {[
                {
                  category: "Anomaly check",
                  prompt: filters.year
                    ? `Break down return rate by category in ${filters.year}`
                    : "Why did order volume spike on Sep 17, 2026?",
                  icon: TrendingUp,
                },
                {
                  category: "Account activation",
                  prompt: "Which customers have never placed an order?",
                  icon: Users,
                },
                {
                  category: "Revenue leaders",
                  prompt: "Top 10 customers by lifetime revenue",
                  icon: BarChart3,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.prompt}
                    type="button"
                    onClick={() => onAskQuestion(item.prompt)}
                    className="group flex h-full w-full items-start justify-between gap-3 px-5 py-4 text-left transition hover:bg-[var(--surface-muted)] sm:px-6"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-secondary)] transition group-hover:border-[var(--border-strong)] group-hover:bg-[var(--surface)] group-hover:text-[var(--ink)]">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[var(--muted)]">
                          {item.category}
                        </div>
                        <div className="mt-0.5 text-[13px] font-medium leading-snug text-[var(--ink)]">
                          {item.prompt}
                        </div>
                      </div>
                    </div>
                    <ArrowUpRight className="mt-1 h-4 w-4 shrink-0 text-[var(--muted)] opacity-50 transition group-hover:opacity-100 group-hover:text-[var(--ink)]" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}

function KpiSummaryCard({
  label,
  value,
  badge,
  headline,
  sub,
  footerIcon: FooterIcon,
}: {
  label: string;
  value: string;
  badge: {
    text: string;
    tone: "neutral" | "warn";
  };
  headline: string;
  sub: string;
  footerIcon?: React.ComponentType<{ className?: string }>;
}) {
  const badgeClasses =
    badge.tone === "warn"
      ? "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--warn)]"
      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-secondary)]";

  return (
    <div className="ui-card flex min-w-0 flex-col justify-between gap-4 p-5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate whitespace-nowrap text-[13px] text-[var(--muted)]">{label}</span>
          <span
            className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums ${badgeClasses}`}
          >
            {badge.text}
          </span>
        </div>
        <div className="tabular-nums text-[28px] font-semibold leading-tight tracking-[-0.03em] text-[var(--ink)]">
          {value}
        </div>
      </div>

      <div className="space-y-0.5">
        <div className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink)]">
          <span className="truncate">{headline}</span>
          {FooterIcon && <FooterIcon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />}
        </div>
        <div className="truncate text-[12px] text-[var(--muted)] tabular-nums">{sub}</div>
      </div>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  const isSet = Boolean(value);
  return (
    <label
      className={`inline-flex h-8 items-center gap-2 rounded-lg border pl-2.5 pr-2 text-xs transition focus-within:border-[var(--border-strong)] ${
        isSet
          ? "border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[var(--ink)]"
          : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:border-[var(--border-strong)]"
      }`}
    >
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer bg-transparent font-medium text-[var(--ink)] outline-none focus:outline-none focus-visible:outline-none"
      >
        <option value="" className="bg-[var(--surface)] text-[var(--ink)]">
          All
        </option>
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-[var(--surface)] text-[var(--ink)]">
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
      </div>
      <div className="h-96 rounded-xl bg-[var(--surface-subtle)]" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="h-80 rounded-xl bg-[var(--surface-subtle)] lg:col-span-7" />
        <div className="h-80 rounded-xl bg-[var(--surface-subtle)] lg:col-span-5" />
      </div>
    </div>
  );
}
