import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Info,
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
import { MultiSelectFilter } from "./MultiSelectFilter";

const COLD_START_DISMISSED_KEY = "orders-cold-start-dismissed";

export function DashboardPage({
  onAskQuestion,
  onMetricsLoaded,
}: {
  onAskQuestion: (question: string) => void;
  onMetricsLoaded?: (metrics: DashboardMetrics) => void;
}) {
  const [filters, setFilters] = useState<DashboardFilters>({});
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [slowLoad, setSlowLoad] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showColdNotice, setShowColdNotice] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(COLD_START_DISMISSED_KEY) !== "1";
    } catch {
      return true;
    }
  });
  const abortRef = useRef<AbortController | null>(null);

  const selectedYears = filters.years ?? [];
  const selectedSegments = filters.segments ?? [];
  const selectedRegions = filters.regions ?? [];
  const selectedCategories = filters.categories ?? [];

  const totalSelectedCount =
    selectedYears.length +
    selectedSegments.length +
    selectedRegions.length +
    selectedCategories.length;
  const hasFilters = totalSelectedCount > 0;

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      if (opts?.silent) setRefreshing(true);
      else {
        setLoading(true);
        setSlowLoad(false);
      }
      setError(null);

      const slowTimer = window.setTimeout(() => {
        if (!controller.signal.aborted && !opts?.silent) setSlowLoad(true);
      }, 3000);

      try {
        const res = await fetchDashboardMetrics(filters, controller.signal);
        setData(res);
        const isUnfiltered =
          !(filters.years?.length) &&
          !(filters.segments?.length) &&
          !(filters.regions?.length) &&
          !(filters.categories?.length);
        if (isUnfiltered) {
          onMetricsLoaded?.(res);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Could not load metrics.");
      } finally {
        window.clearTimeout(slowTimer);
        if (!controller.signal.aborted) {
          setLoading(false);
          setSlowLoad(false);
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

  function dismissColdNotice() {
    setShowColdNotice(false);
    try {
      window.sessionStorage.setItem(COLD_START_DISMISSED_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

  function toggleYear(year: number) {
    setFilters((prev) => {
      const curr = prev.years ?? [];
      const next = curr.includes(year) ? curr.filter((y) => y !== year) : [...curr, year];
      return { ...prev, years: next.sort((a, b) => b - a) };
    });
  }

  function toggleCategory(category: string) {
    setFilters((prev) => {
      const curr = prev.categories ?? [];
      const next = curr.includes(category)
        ? curr.filter((c) => c !== category)
        : [...curr, category];
      return { ...prev, categories: next };
    });
  }

  function toggleSegmentRegion(segment: string, region: string) {
    setFilters((prev) => {
      const currSeg = prev.segments ?? [];
      const currReg = prev.regions ?? [];
      const isExactSame =
        currSeg.length === 1 &&
        currSeg[0] === segment &&
        currReg.length === 1 &&
        currReg[0] === region;
      return {
        ...prev,
        segments: isExactSame ? [] : [segment],
        regions: isExactSame ? [] : [region],
      };
    });
  }

  function removeFilterValue(
    key: "years" | "segments" | "regions" | "categories",
    value: string | number,
  ) {
    setFilters((prev) => {
      if (key === "years") {
        return { ...prev, years: (prev.years ?? []).filter((y) => y !== Number(value)) };
      }
      return { ...prev, [key]: (prev[key] ?? []).filter((item) => item !== value) };
    });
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
    ? `${totalSelectedCount} ${totalSelectedCount === 1 ? "filter" : "filters"} applied`
    : "All years & segments";

  return (
    <div className="mx-auto w-full max-w-[1380px] space-y-5 px-4 pb-12 pt-5 sm:px-6 lg:px-7">
      {/* Dismissible cold-start disclaimer */}
      {showColdNotice && (
        <div
          role="note"
          className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2.5 text-xs text-[var(--muted)]"
        >
          <div className="flex items-start gap-2 leading-relaxed">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />
            <span>
              <strong className="font-medium text-[var(--ink-secondary)]">Heads up:</strong>{" "}
              If this is your first load in a while, numbers may take 30–60 seconds while the analytics service wakes up. Once warm, filtering and charts respond right away.
            </span>
          </div>
          <button
            type="button"
            onClick={dismissColdNotice}
            aria-label="Dismiss cold start notice"
            className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Row 1: Informational coverage metadata + single matched Refresh button */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--muted)]">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            Data range:{" "}
            <span className="font-medium tabular-nums text-[var(--ink-secondary)]">
              {rangeLabel ?? "Loading..."}
            </span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => void load({ silent: true })}
          disabled={refreshing || loading}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          <span>{refreshing ? "Refreshing" : "Refresh"}</span>
        </button>
      </div>

      {/* Row 2: Dedicated grouped Filters bar with multi-select controls + active-filters tooltip/popover */}
      <div
        role="region"
        aria-label="Dashboard filters"
        className="ui-card flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 pr-1 text-xs font-medium text-[var(--muted)]">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters</span>
          </span>
          <span className="hidden h-5 w-px bg-[var(--border)] sm:inline-block" aria-hidden="true" />

          <MultiSelectFilter
            label="Year"
            options={(data?.options.years ?? []).map((y) => ({ value: String(y), label: String(y) }))}
            selected={selectedYears.map(String)}
            onChange={(vals) =>
              setFilters((p) => ({
                ...p,
                years: vals.map(Number).filter(Number.isFinite).sort((a, b) => b - a),
              }))
            }
          />
          <MultiSelectFilter
            label="Segment"
            options={(data?.options.segments ?? []).map((s) => ({ value: s, label: s }))}
            selected={selectedSegments}
            onChange={(vals) => setFilters((p) => ({ ...p, segments: vals }))}
          />
          <MultiSelectFilter
            label="Region"
            options={(data?.options.regions ?? []).map((r) => ({ value: r, label: r }))}
            selected={selectedRegions}
            onChange={(vals) => setFilters((p) => ({ ...p, regions: vals }))}
          />
          <MultiSelectFilter
            label="Category"
            options={(data?.options.categories ?? []).map((c) => ({ value: c, label: c }))}
            selected={selectedCategories}
            onChange={(vals) => setFilters((p) => ({ ...p, categories: vals }))}
          />
        </div>

        <div className="flex items-center gap-2">
          {hasFilters ? (
            <>
              <ActiveFiltersTooltip
                years={selectedYears}
                segments={selectedSegments}
                regions={selectedRegions}
                categories={selectedCategories}
                totalCount={totalSelectedCount}
                onRemove={removeFilterValue}
              />
              <button
                type="button"
                onClick={() => setFilters({})}
                className="inline-flex h-8 items-center rounded-lg px-2 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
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
        <DashboardSkeleton slow={slowLoad} />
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
            onSelectYear={(year) => {
              if (year !== null) toggleYear(year);
            }}
          />

          {/* 7 / 5 Grid: Recharts Reconciliation (no Y-axis) + Tremor Category BarList */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <RevenueBridge kpi={data.kpi} />
            </div>
            <div className="lg:col-span-5">
              <CategoryMix
                rows={data.by_category}
                selectedCategories={selectedCategories}
                onToggleCategory={toggleCategory}
                onClearCategories={() => setFilters((p) => ({ ...p, categories: [] }))}
              />
            </div>
          </div>

          {/* Tabbed Data Table (Product / Annual rollup / Segment matrix) */}
          <LedgerTableCard
            products={data.by_product ?? []}
            monthly={data.monthly}
            dataProfile={data.data_profile}
            maxOrderDate={data.kpi.max_order_date}
            matrixRows={data.by_segment_region}
            selectedYears={selectedYears}
            selectedSegments={selectedSegments}
            selectedRegions={selectedRegions}
            onToggleYear={toggleYear}
            onToggleMatrixCell={toggleSegmentRegion}
            onClearMatrix={() => setFilters((p) => ({ ...p, segments: [], regions: [] }))}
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
                  prompt:
                    selectedYears.length === 1
                      ? `Break down return rate by category in ${selectedYears[0]}`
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

function ActiveFiltersTooltip({
  years,
  segments,
  regions,
  categories,
  totalCount,
  onRemove,
}: {
  years: number[];
  segments: string[];
  regions: string[];
  categories: string[];
  totalCount: number;
  onRemove: (key: "years" | "segments" | "regions" | "categories", val: string | number) => void;
}) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pinned) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPinned(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPinned(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pinned]);

  const show = pinned || hovered;
  const groups: {
    key: "years" | "segments" | "regions" | "categories";
    label: string;
    values: (string | number)[];
  }[] = [
    { key: "years", label: "Year", values: years },
    { key: "segments", label: "Segment", values: segments },
    { key: "regions", label: "Region", values: regions },
    { key: "categories", label: "Category", values: categories },
  ].filter((g) => g.values.length > 0) as {
    key: "years" | "segments" | "regions" | "categories";
    label: string;
    values: (string | number)[];
  }[];

  return (
    <div
      ref={rootRef}
      className="relative"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => setPinned((v) => !v)}
        aria-expanded={show}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-subtle)] px-2.5 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--border)]/50"
      >
        <Info className="h-3.5 w-3.5 text-[var(--muted)]" />
        <span className="tabular-nums">
          {totalCount} {totalCount === 1 ? "filter" : "filters"} active
        </span>
      </button>

      {show && (
        <div
          role="tooltip"
          className="absolute left-0 top-[calc(100%+6px)] z-40 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-xs shadow-lg lg:left-auto lg:right-0"
        >
          <div className="mb-2 border-b border-[var(--border)] pb-1.5 font-semibold text-[var(--ink)]">
            Active filters
          </div>
          <div className="space-y-2.5">
            {groups.map((group) => (
              <div key={group.key}>
                <div className="mb-1 text-[11px] font-medium text-[var(--muted)]">
                  {group.label}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.values.map((val) => (
                    <button
                      key={`${group.key}-${val}`}
                      type="button"
                      onClick={() => onRemove(group.key, val)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink)] transition hover:border-[var(--border-strong)]"
                      title={`Remove ${group.label}: ${val}`}
                    >
                      <span>{val}</span>
                      <X className="h-3 w-3 text-[var(--muted)]" />
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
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

function DashboardSkeleton({ slow }: { slow: boolean }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading dashboard">
      {slow && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--muted)]">
          Waking up the analytics service. First load can take 30 to 60 seconds... Good things come to those who are patient 😉
        </div>
      )}
      <div className="grid grid-cols-1 gap-4 animate-pulse sm:grid-cols-2 xl:grid-cols-4">
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
        <div className="h-36 rounded-xl bg-[var(--surface-subtle)]" />
      </div>
      <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
      <div className="grid grid-cols-1 gap-4 animate-pulse lg:grid-cols-12">
        <div className="h-80 rounded-xl bg-[var(--surface-subtle)] lg:col-span-7" />
        <div className="h-80 rounded-xl bg-[var(--surface-subtle)] lg:col-span-5" />
      </div>
    </div>
  );
}
