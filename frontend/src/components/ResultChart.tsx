import { useState } from "react";
import { formatCompactValue } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { computeNiceScale, mapRowsToChartData, type ChartData } from "./chartData";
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
    <figure className="rounded-lg bg-[var(--surface-subtle)]/40 px-4 py-4 sm:px-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <figcaption className="text-xs font-semibold text-[var(--ink)]">{baseChart.title}</figcaption>
        {baseChart.totalRows > baseChart.data.length && effectiveMode !== "donut" && (
          <span className="text-[11px] text-[var(--muted)]">
            Top {baseChart.data.length} of {baseChart.totalRows}
          </span>
        )}
      </div>

      {effectiveMode === "line" && <SimpleLineChart chart={baseChart} />}
      {effectiveMode === "bar" && (
        baseChart.isTimeSeries && !baseChart.hasNegative ? (
          <SimpleVerticalBarChart chart={baseChart} />
        ) : (
          <SimpleHorizontalBarChart chart={baseChart} />
        )
      )}
      {effectiveMode === "donut" && donutChart && <DonutView chart={donutChart} />}
    </figure>
  );
}

function SimpleHorizontalBarChart({ chart }: { chart: ChartData }) {
  const values = chart.data.map((d) => d.value);
  const minVal = Math.min(...values, 0);
  const maxVal = Math.max(...values, 0);
  const totalSpan = maxVal - minVal || 1;
  const zeroPct = chart.hasNegative ? (Math.abs(minVal) / totalSpan) * 100 : 0;

  return (
    <div className="space-y-2.5" role="img" aria-label={`Bar chart of ${chart.title}`}>
      {chart.data.map((datum, index) => {
        const isNegative = datum.value < 0;
        const barWidthPct = (Math.abs(datum.value) / totalSpan) * 100;
        const visibleWidth = datum.value === 0 ? 0 : Math.max(barWidthPct, 2);
        const leftPct = chart.hasNegative
          ? isNegative
            ? zeroPct - visibleWidth
            : zeroPct
          : 0;

        return (
          <div
            key={`${datum.label}-${index}`}
            className="grid grid-cols-[minmax(5.5rem,11rem)_1fr_auto] items-center gap-3"
          >
            <span className="truncate text-xs text-[var(--ink)]" title={datum.label}>
              {datum.label}
            </span>

            <div className="relative h-4 w-full overflow-hidden rounded-full bg-[var(--border)]/60">
              {chart.hasNegative && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 z-10 w-px bg-[var(--ink)]/30"
                  style={{ left: `${zeroPct}%` }}
                />
              )}
              <div
                className="absolute inset-y-0 rounded-full transition-all duration-300"
                style={{
                  left: `${leftPct}%`,
                  width: `${visibleWidth}%`,
                  backgroundColor: isNegative ? "var(--danger)" : "var(--chart-1)",
                }}
                title={`${datum.label}: ${datum.fullValue}`}
              />
            </div>

            <span
              className="min-w-[4.25rem] text-right text-xs font-semibold tabular-nums text-[var(--ink)]"
              title={datum.fullValue}
            >
              {datum.formattedValue}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function SimpleVerticalBarChart({ chart }: { chart: ChartData }) {
  const scale = computeNiceScale(0, Math.max(...chart.data.map((d) => d.value), 1), 3);

  return (
    <div className="grid grid-cols-[3.25rem_1fr] gap-2" role="img" aria-label={`Bar chart of ${chart.title}`}>
      <div className="flex h-44 flex-col justify-between pb-6 text-right text-[10px] tabular-nums text-[var(--muted)]">
        {[...scale.ticks].reverse().map((val) => (
          <span key={val}>{formatCompactValue(val, chart.valueColumn)}</span>
        ))}
      </div>
      <div className="relative h-44 border-b border-[var(--border-strong)]">
        <div className="relative flex h-[calc(100%-1.5rem)] items-end gap-3 px-2 sm:px-4">
          {chart.data.map((datum, i) => {
            const heightPct = datum.value === 0 ? 0 : Math.max((datum.value / scale.max) * 100, 2);
            return (
              <div
                key={`${datum.label}-${i}`}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              >
                <span
                  className="mb-1 text-[10px] font-semibold tabular-nums text-[var(--ink)]"
                  title={datum.fullValue}
                >
                  {datum.formattedValue}
                </span>
                <div
                  className="w-full max-w-12 rounded-t-sm bg-[var(--chart-1)]"
                  style={{ height: `${heightPct}%` }}
                  title={`${datum.label}: ${datum.fullValue}`}
                />
              </div>
            );
          })}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex h-6 gap-3 px-2 sm:px-4">
          {chart.data.map((datum, i) => (
            <span
              key={`${datum.label}-${i}`}
              className="flex-1 truncate pt-1 text-center text-[10px] text-[var(--muted)]"
            >
              {datum.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function SimpleLineChart({ chart }: { chart: ChartData }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const w = 640;
  const h = 190;
  const padLeft = 54;
  const padRight = 22;
  const padTop = 24;
  const padBottom = 30;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const vals = chart.data.map((d) => d.value);
  const scale = computeNiceScale(Math.min(...vals, 0), Math.max(...vals, 1), 3);
  const span = scale.max - scale.min || 1;
  const stepX = chart.data.length > 1 ? plotW / (chart.data.length - 1) : plotW;

  const points = chart.data.map((datum, i) => ({
    ...datum,
    x: padLeft + i * stepX,
    y: padTop + plotH - ((datum.value - scale.min) / span) * plotH,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const baselineY = padTop + plotH - ((0 - scale.min) / span) * plotH;
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`;
  const showDirectValues = points.length <= 7;
  const labelStride = Math.max(1, Math.ceil(points.length / 8));
  const activePoint = hovered !== null ? points[hovered] : null;

  return (
    <div className="relative" onMouseLeave={() => setHovered(null)}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Line chart of ${chart.title}`}
      >
        <defs>
          <linearGradient id="simple-line-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--chart-1)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {scale.ticks.map((val) => {
          const y = padTop + plotH - ((val - scale.min) / span) * plotH;
          return (
            <g key={val}>
              <line
                x1={padLeft}
                x2={w - padRight}
                y1={y}
                y2={y}
                stroke={val === 0 ? "var(--border-strong)" : "var(--border)"}
                strokeDasharray={val === 0 ? undefined : "3 3"}
              />
              <text
                x={padLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="fill-[var(--muted)] text-[10px] tabular-nums"
              >
                {formatCompactValue(val, chart.valueColumn)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill="url(#simple-line-grad)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--chart-1)"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {points.map((p, i) => {
          const isHovered = hovered === i;
          return (
            <g key={`${p.label}-${i}`} onMouseEnter={() => setHovered(i)} className="cursor-pointer">
              <circle cx={p.x} cy={p.y} r="16" fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 5.5 : 3.5}
                fill={isHovered ? "var(--chart-1)" : "var(--surface)"}
                stroke="var(--chart-1)"
                strokeWidth="2"
              />
              {(showDirectValues || isHovered) && (
                <text
                  x={p.x}
                  y={p.y - 10}
                  textAnchor="middle"
                  className="fill-[var(--ink)] text-[10px] font-semibold tabular-nums"
                >
                  {p.formattedValue}
                </text>
              )}
              {(i % labelStride === 0 || i === points.length - 1) && (
                <text
                  x={p.x}
                  y={h - 8}
                  textAnchor="middle"
                  className="fill-[var(--muted)] text-[10px]"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {activePoint && (
        <div
          className="pointer-events-none absolute top-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs shadow-sm"
          style={{
            left: `${Math.min(Math.max((activePoint.x / w) * 100, 12), 84)}%`,
            transform: "translateX(-50%)",
          }}
        >
          <span className="text-[var(--muted)]">{activePoint.label}: </span>
          <strong className="font-semibold tabular-nums text-[var(--ink)]">{activePoint.fullValue}</strong>
        </div>
      )}
    </div>
  );
}
