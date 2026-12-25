import { useId, useMemo, useState } from "react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  ReferenceArea,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertCircle, BarChart3, TrendingUp } from "lucide-react";
import type { DataProfile, MonthlyMetric } from "../../api";
import { computeNiceScale } from "../chartData";
import {
  buildContinuousMonths,
  formatDateShort,
  formatMonthAxis,
  formatMonthLong,
  formatMonthShort,
  int,
  money,
  moneyCompact,
  pct,
  type ContinuousMonthPoint,
} from "./helpers";

type TrendMetricKey = "total_revenue" | "total_orders" | "average_order_value";
type ChartKind = "area" | "bar";

interface ChartDatum extends ContinuousMonthPoint {
  displayLabel: string;
  primaryValue: number;
  grossValue: number;
}

export function MonthlyTrendSection({
  rows,
  dataProfile,
  maxOrderDate,
  onSelectYear,
}: {
  rows: MonthlyMetric[];
  dataProfile?: DataProfile;
  maxOrderDate: string | null;
  onSelectYear: (year: number | null) => void;
}) {
  const [metric, setMetric] = useState<TrendMetricKey>("total_revenue");
  const [chartKind, setChartKind] = useState<ChartKind>("area");
  const [showGross, setShowGross] = useState(false);
  const [focusScale, setFocusScale] = useState(false);
  const primaryGradId = useId();
  const grossGradId = useId();

  const { points, gapMonths, spikeMonthKey } = useMemo(
    () =>
      buildContinuousMonths(rows, {
        maxOrderDate,
        spikeDate: dataProfile?.slice_peak_day_date,
        spikeOrders: dataProfile?.slice_peak_day_orders,
      }),
    [rows, maxOrderDate, dataProfile?.slice_peak_day_date, dataProfile?.slice_peak_day_orders],
  );

  const chartData: ChartDatum[] = useMemo(
    () =>
      points.map((p) => ({
        ...p,
        displayLabel: formatMonthAxis(p.order_month),
        primaryValue: p.isGap ? 0 : Number(p[metric] ?? 0),
        grossValue: p.isGap ? 0 : Number(p.gross_revenue ?? 0),
      })),
    [points, metric],
  );

  const activePoints = useMemo(() => chartData.filter((p) => !p.isGap), [chartData]);
  const nonPeakMax = useMemo(() => {
    const vals = activePoints
      .filter((p) => !p.isSpike && !(p.isPartial && metric === "average_order_value"))
      .map((p) => (metric === "total_revenue" && showGross ? p.grossValue : p.primaryValue));
    return vals.length ? Math.max(...vals, 1) : 1;
  }, [activePoints, metric, showGross]);

  const rawMax = useMemo(() => {
    const vals = activePoints.map((p) =>
      metric === "total_revenue" && showGross ? p.grossValue : p.primaryValue,
    );
    return vals.length ? Math.max(...vals, 1) : 1;
  }, [activePoints, metric, showGross]);

  const canFocusScale = rawMax > nonPeakMax * 1.5;
  const effectiveFocus = focusScale && canFocusScale;
  const yScale = useMemo(() => {
    const targetMax = effectiveFocus ? nonPeakMax * 1.12 : rawMax;
    return computeNiceScale(0, targetMax, 4);
  }, [effectiveFocus, nonPeakMax, rawMax]);

  // Clean, unambiguous ticks: anchor January years + mid-year July (or all months when <= 14)
  const axisTicks = useMemo(() => {
    if (chartData.length <= 14) return chartData.map((d) => d.order_month);
    const chosen: string[] = [];
    for (let i = 0; i < chartData.length; i++) {
      const p = chartData[i];
      if (i === 0 || i === chartData.length - 1 || p.month === 1 || p.month === 7) {
        chosen.push(p.order_month);
      }
    }
    return chosen;
  }, [chartData]);

  const gapSpans = useMemo(() => {
    const spans: { start: string; end: string; count: number }[] = [];
    let start: string | null = null;
    let end: string | null = null;
    let count = 0;
    for (const p of chartData) {
      if (p.isGap) {
        if (!start) start = p.order_month;
        end = p.order_month;
        count += 1;
      } else if (start && end) {
        spans.push({ start, end, count });
        start = null;
        end = null;
        count = 0;
      }
    }
    if (start && end) spans.push({ start, end, count });
    return spans;
  }, [chartData]);

  const spikeDatum = useMemo(
    () => (spikeMonthKey ? chartData.find((p) => p.order_month === spikeMonthKey) ?? null : null),
    [chartData, spikeMonthKey],
  );
  const partialDatum = useMemo(
    () => chartData.find((p) => p.isPartial) ?? null,
    [chartData],
  );

  const isCurrency = metric !== "total_orders";

  if (!chartData.length) {
    return (
      <section className="ui-card flex h-72 items-center justify-center p-6 text-sm text-[var(--muted)]">
        No monthly order activity matches the current filters.
      </section>
    );
  }

  return (
    <section aria-label="Monthly trend" className="ui-card overflow-hidden">
      {/* Header row — modeled directly on shadcn dashboard-01 chart card */}
      <div className="flex flex-col gap-3 border-b border-[var(--border)] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            {metric === "total_revenue"
              ? "Revenue over time"
              : metric === "total_orders"
                ? "Orders over time"
                : "Average order value"}
          </h2>
          <p className="text-[12.5px] text-[var(--muted)]">
            Continuous monthly timeline ({formatMonthShort(activePoints[0].order_month)} –{" "}
            {formatMonthShort(activePoints[activePoints.length - 1].order_month)})
            {gapMonths.length > 0
              ? ` · ${gapMonths.length} empty ${gapMonths.length === 1 ? "month" : "months"} preserved`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {metric === "total_revenue" && (
            <button
              type="button"
              role="switch"
              aria-checked={showGross}
              onClick={() => setShowGross((v) => !v)}
              className="inline-flex h-8 items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
              title="Overlay gross order value (all statuses) above completed revenue"
            >
              <span>Gross overlay</span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                  showGross ? "bg-[var(--ink)]" : "bg-[var(--border-strong)]"
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 transform rounded-full bg-[var(--surface)] transition-transform ${
                    showGross ? "translate-x-3.5" : "translate-x-0.5"
                  }`}
                />
              </span>
            </button>
          )}

          {canFocusScale && (
            <div
              role="radiogroup"
              aria-label="Y-axis scale"
              className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs"
              title="Choose Full scale (0 to spike) or Capped scale (zooms below Sep '26 spike)"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!effectiveFocus}
                onClick={() => setFocusScale(false)}
                className={`h-full rounded-md px-2.5 font-medium transition ${
                  !effectiveFocus
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Full scale
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={effectiveFocus}
                onClick={() => setFocusScale(true)}
                className={`h-full rounded-md px-2.5 font-medium transition ${
                  effectiveFocus
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                Capped
              </button>
            </div>
          )}

          <div
            role="group"
            aria-label="Chart style"
            className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setChartKind("area")}
              aria-pressed={chartKind === "area"}
              title="Area chart"
              className={`flex h-full items-center justify-center rounded-md px-2 transition ${
                chartKind === "area"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setChartKind("bar")}
              aria-pressed={chartKind === "bar"}
              title="Bar chart"
              className={`flex h-full items-center justify-center rounded-md px-2 transition ${
                chartKind === "bar"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Trend metric"
            className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs"
          >
            {(
              [
                ["total_revenue", "Revenue"],
                ["total_orders", "Orders"],
                ["average_order_value", "AOV"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={metric === key}
                onClick={() => {
                  setMetric(key);
                  setFocusScale(false);
                }}
                className={`h-full rounded-md px-2.5 font-medium transition ${
                  metric === key
                    ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inline factual legend + anomaly pills */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 pt-4 text-xs sm:px-6">
        <div className="flex flex-wrap items-center gap-4 text-[var(--muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />
            {metric === "total_revenue"
              ? "Completed revenue"
              : metric === "total_orders"
                ? "Total orders"
                : "Completed AOV"}
          </span>
          {metric === "total_revenue" && showGross && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-2)] opacity-70" />
              Gross order value
            </span>
          )}
          {gapMonths.length > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-3 rounded-[2px] border border-[var(--border-strong)] bg-[var(--surface-subtle)]" />
              Gap ({gapMonths.length}m)
            </span>
          )}
        </div>

        {(spikeDatum || partialDatum) && (
          <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
            {spikeDatum && dataProfile?.slice_peak_day_date && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--warn)]/30 bg-[var(--warn-soft)] px-2.5 py-0.5 font-medium text-[var(--warn)]">
                <AlertCircle className="h-3 w-3 shrink-0" />
                {formatMonthShort(spikeDatum.order_month)} spike:{" "}
                {int(dataProfile.slice_peak_day_orders)} orders on{" "}
                {formatDateShort(dataProfile.slice_peak_day_date)}
              </span>
            )}
            {partialDatum && (
              <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 font-medium text-[var(--muted)]">
                {formatMonthShort(partialDatum.order_month)} partial ({int(partialDatum.processing_orders)} open)
              </span>
            )}
          </div>
        )}
      </div>

      {/* Recharts Canvas */}
      <div className="h-[296px] w-full min-w-0 px-2 pb-4 pt-3 sm:px-4">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <ComposedChart
            data={chartData}
            margin={{ top: 14, right: 18, left: 4, bottom: 4 }}
            onClick={(state) => {
              const payload = (state as { activePayload?: Array<{ payload?: ChartDatum }> })?.activePayload?.[0]?.payload;
              if (payload && !payload.isGap) {
                onSelectYear(payload.year);
              }
            }}
          >
            <defs>
              <linearGradient id={primaryGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.28} />
                <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.01} />
              </linearGradient>
              <linearGradient id={grossGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--chart-2)" stopOpacity={0.12} />
                <stop offset="95%" stopColor="var(--chart-2)" stopOpacity={0.0} />
              </linearGradient>
            </defs>

            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="3 3"
              strokeOpacity={0.9}
            />

            {gapSpans.map((span) => (
              <ReferenceArea
                key={span.start}
                x1={span.start}
                x2={span.end}
                fill="var(--surface-subtle)"
                fillOpacity={0.85}
                stroke="var(--border-strong)"
                strokeDasharray="3 3"
                label={{
                  value: `${span.count}m gap`,
                  position: "insideTop",
                  fill: "var(--muted)",
                  fontSize: 10.5,
                  dy: 8,
                }}
              />
            ))}

            <XAxis
              dataKey="order_month"
              ticks={axisTicks}
              axisLine={false}
              tickLine={false}
              minTickGap={22}
              tickMargin={10}
              tickFormatter={(val: string) => formatMonthAxis(val)}
            />

            <YAxis
              axisLine={false}
              tickLine={false}
              width={56}
              domain={[0, yScale.max]}
              ticks={yScale.ticks}
              allowDataOverflow={effectiveFocus}
              tickFormatter={(val: number) => (isCurrency ? moneyCompact(val) : int(val))}
            />

            <Tooltip
              cursor={{
                stroke: "var(--border-strong)",
                strokeWidth: 1,
                fill: "var(--surface-subtle)",
                fillOpacity: 0.45,
              }}
              content={<CustomTooltip isCurrency={isCurrency} metric={metric} />}
            />

            {chartKind === "area" ? (
              <>
                {metric === "total_revenue" && showGross && (
                  <Area
                    type="monotone"
                    dataKey="grossValue"
                    name="Gross order value"
                    stroke="var(--chart-2)"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                    strokeOpacity={0.65}
                    fill={`url(#${grossGradId})`}
                    activeDot={{ r: 3.5, fill: "var(--chart-2)", stroke: "var(--surface)", strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                )}
                <Area
                  type="monotone"
                  dataKey="primaryValue"
                  name={
                    metric === "total_revenue"
                      ? "Completed revenue"
                      : metric === "total_orders"
                        ? "Total orders"
                        : "Average order value"
                  }
                  stroke="var(--chart-1)"
                  strokeWidth={2}
                  fill={`url(#${primaryGradId})`}
                  activeDot={{ r: 5, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              </>
            ) : (
              <>
                {metric === "total_revenue" && showGross && (
                  <Bar
                    dataKey="grossValue"
                    name="Gross order value"
                    fill="var(--surface-subtle)"
                    stroke="var(--border-strong)"
                    strokeWidth={1}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                    isAnimationActive={false}
                  />
                )}
                <Bar
                  dataKey="primaryValue"
                  name={
                    metric === "total_revenue"
                      ? "Completed revenue"
                      : metric === "total_orders"
                        ? "Total orders"
                        : "Average order value"
                  }
                  fill="var(--chart-1)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </>
            )}

            {spikeDatum && !effectiveFocus && (
              <ReferenceDot
                x={spikeDatum.order_month}
                y={spikeDatum.primaryValue}
                r={4.5}
                fill="var(--warn)"
                stroke="var(--surface)"
                strokeWidth={2}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function CustomTooltip({
  active,
  payload,
  isCurrency,
  metric,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartDatum }>;
  isCurrency: boolean;
  metric: TrendMetricKey;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;

  return (
    <div className="min-w-[210px] rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 text-xs shadow-lg">
      <div className="mb-2 flex items-center justify-between gap-3 border-b border-[var(--border)] pb-1.5">
        <span className="font-semibold text-[var(--ink)]">{formatMonthLong(d.order_month)}</span>
        {d.isGap && (
          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
            No orders
          </span>
        )}
        {d.isSpike && (
          <span className="rounded bg-[var(--warn-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warn)]">
            Spike
          </span>
        )}
        {d.isPartial && (
          <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--muted)]">
            Partial
          </span>
        )}
      </div>

      {d.isGap ? (
        <p className="text-[11.5px] leading-snug text-[var(--muted)]">
          No order records exist for this month. Shown as a gap to keep time spacing accurate.
        </p>
      ) : (
        <div className="space-y-1.5 tabular-nums">
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-1)]" />
              Completed rev.
            </span>
            <span className={metric === "total_revenue" ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-secondary)]"}>
              {money(d.total_revenue)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="inline-flex items-center gap-1.5 text-[var(--muted)]">
              <span className="h-2 w-2 rounded-full bg-[var(--chart-2)] opacity-70" />
              Gross value
            </span>
            <span className="text-[var(--ink-secondary)]">{money(d.gross_revenue)}</span>
          </div>
          <div className="my-1 border-t border-[var(--border)]" />
          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--muted)]">Orders</span>
            <span className={!isCurrency ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-secondary)]"}>
              {int(d.total_orders)}{" "}
              <span className="font-normal text-[var(--muted)]">({int(d.completed_orders)} ok)</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--muted)]">AOV</span>
            <span className={metric === "average_order_value" ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-secondary)]"}>
              {money(d.average_order_value, 2)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-[var(--muted)]">Cancel / return</span>
            <span
              className={
                (d.cancel_return_rate_pct ?? 0) >= 20
                  ? "font-medium text-[var(--warn)]"
                  : "text-[var(--ink-secondary)]"
              }
            >
              {pct(d.cancel_return_rate_pct)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
