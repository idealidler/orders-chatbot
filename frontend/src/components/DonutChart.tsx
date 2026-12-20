import { useState } from "react";
import { formatCompactValue } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { mapRowsToChartData, type ChartData } from "./chartData";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];
const CX = 98;
const CY = 98;
const R = 78;
const INNER = 50;

function point(angle: number, radius: number) {
  const radians = ((angle - 90) * Math.PI) / 180;
  return { x: CX + radius * Math.cos(radians), y: CY + radius * Math.sin(radians) };
}

function arc(start: number, end: number, outerRadius: number) {
  if (end - start >= 359.99) {
    return `M ${CX} ${CY - outerRadius} A ${outerRadius} ${outerRadius} 0 1 1 ${CX - 0.01} ${CY - outerRadius} Z M ${CX} ${CY - INNER} A ${INNER} ${INNER} 0 1 0 ${CX - 0.01} ${CY - INNER} Z`;
  }
  const a = point(start, outerRadius);
  const b = point(end, outerRadius);
  const c = point(end, INNER);
  const d = point(start, INNER);
  const large = end - start > 180 ? 1 : 0;
  return `M ${a.x} ${a.y} A ${outerRadius} ${outerRadius} 0 ${large} 1 ${b.x} ${b.y} L ${c.x} ${c.y} A ${INNER} ${INNER} 0 ${large} 0 ${d.x} ${d.y} Z`;
}

/** Inner reusable donut visual shared by DonutChart and ResultChart mode switcher. */
export function DonutView({ chart }: { chart: ChartData }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const total = chart.data.reduce((sum, datum) => sum + datum.value, 0);
  if (total <= 0) return <ChartEmptyState />;

  const slices = chart.data.map((datum, index) => {
    const start = chart.data.slice(0, index).reduce((sum, item) => sum + (item.value / total) * 360, 0);
    const end = start + (datum.value / total) * 360;
    const share = datum.pctLabel ?? `${((datum.value / total) * 100).toFixed(1)}%`;
    return { ...datum, start, end, share, color: COLORS[index % COLORS.length] };
  });

  const activeSlice = hovered !== null ? slices[hovered] : null;

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-8">
      <svg
        viewBox="0 0 196 196"
        className="h-44 w-44 shrink-0"
        role="img"
        aria-label={chart.title}
        onMouseLeave={() => setHovered(null)}
      >
        {slices.map((slice, index) => {
          const isHovered = hovered === index;
          const isDimmed = hovered !== null && !isHovered;
          return (
            <path
              key={`${slice.label}-${index}`}
              d={arc(slice.start, slice.end, isHovered ? R + 4 : R)}
              fill={slice.color}
              stroke="var(--surface)"
              strokeWidth="2"
              opacity={isDimmed ? 0.35 : 1}
              tabIndex={0}
              role="button"
              aria-label={`${slice.label}: ${slice.fullValue} (${slice.share})`}
              className="cursor-pointer outline-none transition-all duration-200 focus-visible:opacity-100"
              onMouseEnter={() => setHovered(index)}
              onFocus={() => setHovered(index)}
              onBlur={() => setHovered(null)}
            >
              <title>{`${slice.label}: ${slice.fullValue} (${slice.share})`}</title>
            </path>
          );
        })}
        <text x={CX} y={CY - 8} textAnchor="middle" className="fill-[var(--muted)] text-[10px]">
          {activeSlice ? activeSlice.label : "Total"}
        </text>
        <text x={CX} y={CY + 10} textAnchor="middle" className="fill-[var(--ink)] text-[15px] font-semibold tabular-nums">
          {activeSlice ? activeSlice.formattedValue : formatCompactValue(total, chart.valueColumn)}
        </text>
        {activeSlice && (
          <text x={CX} y={CY + 24} textAnchor="middle" className="fill-[var(--accent-ink)] text-[10px] font-medium tabular-nums">
            {activeSlice.share}
          </text>
        )}
      </svg>

      <ul className="w-full min-w-0 flex-1 space-y-1.5" aria-label="Chart legend">
        {slices.map((slice, index) => {
          const isActive = hovered === null || hovered === index;
          return (
            <li
              key={`${slice.label}-${index}`}
              onMouseEnter={() => setHovered(index)}
              onMouseLeave={() => setHovered(null)}
              className={`flex items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-xs transition ${
                hovered === index ? "bg-[var(--surface-subtle)]" : ""
              } ${isActive ? "opacity-100" : "opacity-50"}`}
            >
              <span className="flex min-w-0 items-center gap-2 text-[var(--ink)]">
                <span className="h-2.5 w-2.5 shrink-0 rounded-xs" style={{ backgroundColor: slice.color }} />
                <span className="truncate font-medium">{slice.label}</span>
              </span>
              <span className="flex shrink-0 items-baseline gap-2.5 tabular-nums">
                <span className="text-[var(--muted)]">{slice.share}</span>
                <span className="min-w-[4.25rem] text-right font-semibold text-[var(--ink)]" title={slice.fullValue}>
                  {slice.formattedValue}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Standalone donut chart card (aggregates tail slices into "Other" so totals always match 100%). */
export function DonutChart({ rows }: { rows: unknown }) {
  const chart = mapRowsToChartData(rows, { limit: 6, aggregateTailAsOther: true });
  if (!chart || chart.total <= 0) return <ChartEmptyState />;
  return (
    <figure className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5" aria-label={`Donut chart: ${chart.title}`}>
      <figcaption className="mb-3 text-sm font-semibold text-[var(--ink)]">{chart.title}</figcaption>
      <DonutView chart={chart} />
    </figure>
  );
}
