import { useId } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatCompactValue } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { mapRowsToChartData, type ChartData, type ChartDatum } from "./chartData";
import { DonutView } from "./DonutChart";

export type ChartMode = "line" | "bar" | "donut";

export function ResultChart({
  rows,
  question,
  defaultMode,
}: {
  rows: unknown;
  question?: string;
  defaultMode?: ChartMode;
}) {
  const baseChart = mapRowsToChartData(rows, { limit: 15, question });
  if (!baseChart) return <ChartEmptyState />;

  const inferredMode: ChartMode =
    defaultMode ?? (baseChart.isTimeSeries && !baseChart.hasNegative ? "line" : "bar");
  const canDonut =
    !baseChart.hasNegative &&
    baseChart.total > 0 &&
    baseChart.data.length >= 2 &&
    !baseChart.isTimeSeries;
  const effectiveMode: ChartMode = inferredMode === "donut" && !canDonut ? "bar" : inferredMode;

  const donutChart =
    effectiveMode === "donut"
      ? mapRowsToChartData(rows, { limit: 6, question, aggregateTailAsOther: true })
      : null;

  return (
    <figure className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 sm:p-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <figcaption className="text-[13px] font-semibold text-[var(--ink)]">{baseChart.title}</figcaption>
        {baseChart.totalRows > baseChart.data.length && effectiveMode !== "donut" && (
          <span className="text-[11px] text-[var(--muted)]">
            Top {baseChart.data.length} of {baseChart.totalRows}
          </span>
        )}
      </div>

      {effectiveMode === "line" && <RechartsAreaView chart={baseChart} />}
      {effectiveMode === "bar" && (
        baseChart.isTimeSeries && !baseChart.hasNegative ? (
          <RechartsVerticalBarView chart={baseChart} />
        ) : (
          <RechartsHorizontalBarView chart={baseChart} />
        )
      )}
      {effectiveMode === "donut" && donutChart && <DonutView chart={donutChart} />}
    </figure>
  );
}

function ChatTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartDatum }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs shadow-lg">
      <div className="text-[var(--muted)]">{d.label}</div>
      <div className="mt-0.5 font-semibold tabular-nums text-[var(--ink)]">
        {d.fullValue}
        {d.pctLabel ? <span className="ml-1.5 font-normal text-[var(--muted)]">({d.pctLabel})</span> : null}
      </div>
    </div>
  );
}

function RechartsAreaView({ chart }: { chart: ChartData }) {
  const gradId = useId();
  return (
    <div className="h-[220px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <AreaChart data={chart.data} margin={{ top: 10, right: 14, left: 2, bottom: 2 }}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--chart-1)" stopOpacity={0.28} />
              <stop offset="95%" stopColor="var(--chart-1)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} minTickGap={20} tickMargin={8} />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={54}
            tickFormatter={(v: number) => formatCompactValue(v, chart.valueColumn)}
          />
          <Tooltip content={<ChatTooltip />} />
          <Area
            type="monotone"
            dataKey="value"
            stroke="var(--chart-1)"
            strokeWidth={2}
            fill={`url(#${gradId})`}
            activeDot={{ r: 4.5, fill: "var(--chart-1)", stroke: "var(--surface)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function RechartsVerticalBarView({ chart }: { chart: ChartData }) {
  return (
    <div className="h-[220px] w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={chart.data} margin={{ top: 10, right: 12, left: 2, bottom: 2 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={8} />
          <YAxis
            axisLine={false}
            tickLine={false}
            width={54}
            tickFormatter={(v: number) => formatCompactValue(v, chart.valueColumn)}
          />
          <Tooltip cursor={{ fill: "var(--surface-subtle)", fillOpacity: 0.6 }} content={<ChatTooltip />} />
          <Bar dataKey="value" fill="var(--chart-1)" radius={[5, 5, 0, 0]} maxBarSize={42} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function RechartsHorizontalBarView({ chart }: { chart: ChartData }) {
  const height = Math.max(180, Math.min(420, chart.data.length * 36 + 24));
  return (
    <div className="w-full min-w-0" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart
          data={chart.data}
          layout="vertical"
          margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
        >
          <CartesianGrid horizontal={false} stroke="var(--border)" strokeDasharray="3 3" />
          <XAxis
            type="number"
            axisLine={false}
            tickLine={false}
            tickFormatter={(v: number) => formatCompactValue(v, chart.valueColumn)}
          />
          <YAxis
            type="category"
            dataKey="label"
            axisLine={false}
            tickLine={false}
            width={132}
            tick={{ fontSize: 11.5, fill: "var(--ink-secondary)" }}
          />
          {chart.hasNegative && <ReferenceLine x={0} stroke="var(--border-strong)" />}
          <Tooltip cursor={{ fill: "var(--surface-subtle)", fillOpacity: 0.6 }} content={<ChatTooltip />} />
          <Bar dataKey="value" radius={[0, 5, 5, 0]} maxBarSize={24} isAnimationActive={false}>
            {chart.data.map((entry, idx) => (
              <Cell
                key={`${entry.label}-${idx}`}
                fill={entry.value < 0 ? "var(--danger)" : "var(--chart-1)"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
