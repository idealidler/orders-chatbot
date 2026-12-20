import { useState } from "react";
import { formatColumnName, formatCompactValue } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { computeNiceScale, getMetricColumns, mapRowsToChartData, type ChartData } from "./chartData";
import { DonutView } from "./DonutChart";

export type ChartMode = "line" | "bar" | "donut";

export function ResultChart({
  rows,
  defaultMode,
}: {
  rows: unknown;
  defaultMode?: ChartMode;
}) {
  const metricColumns = getMetricColumns(rows);
  const [selectedMetric, setSelectedMetric] = useState<string | undefined>(undefined);
  const activeMetric =
    selectedMetric && metricColumns.includes(selectedMetric) ? selectedMetric : undefined;

  const baseChart = mapRowsToChartData(rows, { limit: 20, metricColumn: activeMetric });
  const inferredMode: ChartMode =
    defaultMode ?? (baseChart?.isTimeSeries && !baseChart.hasNegative ? "line" : "bar");
  const [chartMode, setChartMode] = useState<ChartMode | null>(null);
  const activeMode: ChartMode = chartMode ?? inferredMode;

  if (!baseChart) return <ChartEmptyState />;

  const canDonut = !baseChart.hasNegative && baseChart.total > 0 && baseChart.data.length >= 2 && !baseChart.isTimeSeries;
  const availableModes: ChartMode[] = baseChart.isTimeSeries
    ? ["line", "bar"]
    : canDonut
      ? ["bar", "donut"]
      : ["bar"];

  const effectiveMode: ChartMode = availableModes.includes(activeMode) ? activeMode : availableModes[0];
  const donutChart =
    effectiveMode === "donut"
      ? mapRowsToChartData(rows, { limit: 6, metricColumn: activeMetric, aggregateTailAsOther: true })
      : null;

  return (
    <figure className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <figcaption className="text-sm font-semibold text-[var(--ink)]">{baseChart.title}</figcaption>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-[var(--muted)]">
            {baseChart.isAdditive && (
              <span>
                Total <strong className="font-semibold text-[var(--ink)]">{formatCompactValue(baseChart.total, baseChart.valueColumn)}</strong>
              </span>
            )}
            {baseChart.peak && (
              <span>
                Peak <strong className="font-medium text-[var(--ink)]">{baseChart.peak.label}</strong> ({baseChart.peak.formattedValue})
              </span>
            )}
            {baseChart.totalRows > baseChart.data.length && effectiveMode !== "donut" && (
              <span>Showing top {baseChart.data.length} of {baseChart.totalRows}</span>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {metricColumns.length > 1 && (
            <div className="inline-flex rounded-md bg-[var(--surface-subtle)] p-0.5" role="group" aria-label="Metric">
              {metricColumns.map((col) => {
                const isSelected = col === baseChart.valueColumn;
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setSelectedMetric(col)}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                      isSelected
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                        : "text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {formatColumnName(col)}
                  </button>
                );
              })}
            </div>
          )}

          {availableModes.length > 1 && (
            <div className="inline-flex rounded-md bg-[var(--surface-subtle)] p-0.5" role="group" aria-label="Chart type">
              {availableModes.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setChartMode(mode)}
                  className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize transition ${
                    effectiveMode === mode
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {effectiveMode === "line" && <TimeSeriesLineChart chart={baseChart} />}
      {effectiveMode === "bar" && (
        baseChart.isTimeSeries && !baseChart.hasNegative ? (
          <VerticalBarChart chart={baseChart} />
        ) : (
          <HorizontalBarChart chart={baseChart} />
        )
      )}
      {effectiveMode === "donut" && donutChart && <DonutView chart={donutChart} />}
    </figure>
  );
}

function HorizontalBarChart({ chart }: { chart: ChartData }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const values = chart.data.map((d) => d.value);
  const minVal = Math.min(...values, 0);
  const maxVal = Math.max(...values, 0);
  const totalSpan = maxVal - minVal || 1;
  const zeroPct = chart.hasNegative ? (Math.abs(minVal) / totalSpan) * 100 : 0;

  return (
    <div
      className={`space-y-2 ${chart.data.length > 10 ? "max-h-96 overflow-y-auto pr-1" : ""}`}
      role="img"
      aria-label={`Bar chart of ${chart.title}`}
    >
      {chart.data.map((datum, index) => {
        const isActive = hovered === null || hovered === index;
        const isNegative = datum.value < 0;
        const barWidthPct = (Math.abs(datum.value) / totalSpan) * 100;
        const visibleWidth = datum.value === 0 ? 0 : Math.max(barWidthPct, 1.5);
        const leftPct = chart.hasNegative
          ? isNegative
            ? zeroPct - visibleWidth
            : zeroPct
          : 0;

        return (
          <div
            key={`${datum.label}-${index}`}
            onMouseEnter={() => setHovered(index)}
            onMouseLeave={() => setHovered(null)}
            className={`grid grid-cols-[minmax(6.5rem,11.5rem)_1fr_auto] items-center gap-3 rounded-md px-1.5 py-1 transition ${
              hovered === index ? "bg-[var(--surface-subtle)]/75" : ""
            } ${isActive ? "opacity-100" : "opacity-55"}`}
          >
            <span className="truncate text-xs font-medium text-[var(--ink)]" title={datum.label}>
              {datum.label}
            </span>

            <div className="relative h-5 w-full overflow-hidden rounded-sm bg-[var(--surface-subtle)]">
              {chart.hasNegative && (
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 z-10 w-px bg-[var(--border-strong)]"
                  style={{ left: `${zeroPct}%` }}
                />
              )}
              <div
                className="absolute inset-y-0 rounded-sm transition-all duration-300"
                style={{
                  left: `${leftPct}%`,
                  width: `${visibleWidth}%`,
                  backgroundColor: isNegative ? "var(--danger)" : "var(--chart-1)",
                }}
                title={`${datum.label}: ${datum.fullValue}${datum.pctLabel ? ` (${datum.pctLabel})` : ""}`}
              />
            </div>

            <span className="flex min-w-[6.25rem] items-baseline justify-end gap-2 text-right tabular-nums" title={datum.fullValue}>
              {datum.pctLabel && (
                <span className="text-[11px] text-[var(--muted)]">{datum.pctLabel}</span>
              )}
              <span className="text-xs font-semibold text-[var(--ink)]">{datum.formattedValue}</span>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function VerticalBarChart({ chart }: { chart: ChartData }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const scale = computeNiceScale(0, Math.max(...chart.data.map((d) => d.value), 1), 4);
  const showLabels = chart.data.length <= 10;

  return (
    <div className="grid grid-cols-[3.5rem_1fr] gap-2" role="img" aria-label={`Bar chart of ${chart.title}`}>
      <div className="flex h-52 flex-col justify-between pb-6 text-right text-[10px] tabular-nums text-[var(--muted)]">
        {[...scale.ticks].reverse().map((val) => (
          <span key={val}>{formatCompactValue(val, chart.valueColumn)}</span>
        ))}
      </div>
      <div className="relative h-52 border-b border-[var(--border)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
          {scale.ticks.map((val, i) => (
            <div
              key={val}
              className={i === scale.ticks.length - 1 ? "" : "border-t border-dashed border-[var(--border)]"}
            />
          ))}
        </div>
        <div className="relative flex h-[calc(100%-1.5rem)] items-end gap-2 px-2 sm:gap-4 sm:px-4">
          {chart.data.map((datum, i) => {
            const heightPct = datum.value === 0 ? 0 : Math.max((datum.value / scale.max) * 100, 1.5);
            const isActive = hovered === null || hovered === i;
            return (
              <div
                key={`${datum.label}-${i}`}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                className={`flex h-full min-w-0 flex-1 flex-col items-center justify-end transition-opacity ${
                  isActive ? "opacity-100" : "opacity-50"
                }`}
              >
                {(showLabels || hovered === i) && (
                  <span
                    className="mb-1 max-w-full truncate text-[10px] font-semibold tabular-nums text-[var(--ink)]"
                    title={datum.fullValue}
                  >
                    {datum.formattedValue}
                  </span>
                )}
                <div
                  className="w-full max-w-14 rounded-t-sm bg-[var(--accent)] transition-all duration-300"
                  style={{ height: `${heightPct}%` }}
                  title={`${datum.label}: ${datum.fullValue}`}
                />
              </div>
            );
          })}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex h-6 gap-2 px-2 sm:gap-4 sm:px-4">
          {chart.data.map((datum, i) => (
            <span
              key={`${datum.label}-${i}`}
              className="flex-1 truncate pt-1 text-center text-[10px] font-medium text-[var(--muted)]"
              title={datum.label}
            >
              {datum.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function TimeSeriesLineChart({ chart }: { chart: ChartData }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const w = 680;
  const h = 230;
  const padLeft = 58;
  const padRight = 24;
  const padTop = 26;
  const padBottom = 34;
  const plotW = w - padLeft - padRight;
  const plotH = h - padTop - padBottom;

  const vals = chart.data.map((d) => d.value);
  const scale = computeNiceScale(Math.min(...vals, 0), Math.max(...vals, 1), 4);
  const span = scale.max - scale.min || 1;
  const stepX = chart.data.length > 1 ? plotW / (chart.data.length - 1) : plotW;
  const gradientId = `area-grad-${chart.valueColumn.replace(/[^a-z0-9]/gi, "")}`;

  const points = chart.data.map((datum, i) => ({
    ...datum,
    x: padLeft + i * stepX,
    y: padTop + plotH - ((datum.value - scale.min) / span) * plotH,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
  const baselineY = padTop + plotH - ((0 - scale.min) / span) * plotH;
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${baselineY} L ${points[0].x} ${baselineY} Z`;
  const activePoint = hovered !== null ? points[hovered] : null;
  const labelStride = Math.max(1, Math.ceil(points.length / 8));
  const showDirectValues = points.length <= 7;

  return (
    <div className="relative" onMouseLeave={() => setHovered(null)}>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="block h-auto w-full overflow-visible"
        role="img"
        aria-label={`Line chart of ${chart.title}`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-1)" stopOpacity="0.28" />
            <stop offset="65%" stopColor="var(--chart-2)" stopOpacity="0.08" />
            <stop offset="100%" stopColor="var(--chart-2)" stopOpacity="0.0" />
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
                x={padLeft - 9}
                y={y + 3}
                textAnchor="end"
                className="fill-[var(--muted)] text-[10px] tabular-nums"
              >
                {formatCompactValue(val, chart.valueColumn)}
              </text>
            </g>
          );
        })}

        <path d={areaPath} fill={`url(#${gradientId})`} />
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {activePoint && (
          <line
            x1={activePoint.x}
            x2={activePoint.x}
            y1={padTop}
            y2={padTop + plotH}
            stroke="var(--accent)"
            strokeOpacity="0.45"
            strokeDasharray="3 3"
          />
        )}

        {points.map((p, i) => {
          const isHovered = hovered === i;
          return (
            <g key={`${p.label}-${i}`} onMouseEnter={() => setHovered(i)} className="cursor-pointer">
              <circle cx={p.x} cy={p.y} r="18" fill="transparent" />
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 6 : 4}
                fill={isHovered ? "var(--accent)" : "var(--surface)"}
                stroke="var(--accent)"
                strokeWidth="2.2"
              />
              {showDirectValues && !isHovered && (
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
                  y={h - 10}
                  textAnchor="middle"
                  className={`text-[10px] ${isHovered ? "fill-[var(--ink)] font-semibold" : "fill-[var(--muted)]"}`}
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
          className="pointer-events-none absolute top-0 z-10 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs shadow-md"
          style={{
            left: `${Math.min(Math.max((activePoint.x / w) * 100, 14), 78)}%`,
            transform: "translateX(-50%)",
          }}
        >
          <p className="font-medium text-[var(--muted)]">{activePoint.label}</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink)]">
            {activePoint.fullValue}
          </p>
          {activePoint.deltaPct !== undefined && (
            <p
              className={`mt-0.5 text-[11px] font-medium tabular-nums ${
                activePoint.deltaPct >= 0 ? "text-[var(--accent-ink)]" : "text-[var(--danger)]"
              }`}
            >
              {activePoint.deltaPct >= 0 ? "+" : ""}
              {activePoint.deltaPct.toFixed(1)}% vs prior
            </p>
          )}
        </div>
      )}
    </div>
  );
}
