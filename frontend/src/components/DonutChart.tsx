import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { formatCompactValue } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { mapRowsToChartData, type ChartData, type ChartDatum } from "./chartData";

const COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
];

function DonutTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: ChartDatum & { share: string } }>;
}) {
  if (!active || !payload?.length) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs shadow-lg">
      <div className="font-semibold text-[var(--ink)]">{d.label}</div>
      <div className="mt-0.5 tabular-nums text-[var(--muted)]">
        {d.fullValue} ({d.share})
      </div>
    </div>
  );
}

/** Reusable Recharts donut visual shared by DonutChart and ResultChart. */
export function DonutView({ chart }: { chart: ChartData }) {
  const total = chart.data.reduce((sum, datum) => sum + datum.value, 0);
  if (total <= 0) return <ChartEmptyState />;

  const slices = chart.data.map((datum, idx) => ({
    ...datum,
    share: datum.pctLabel ?? `${((datum.value / total) * 100).toFixed(1)}%`,
    color: COLORS[idx % COLORS.length],
  }));

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div className="relative h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <PieChart>
            <Pie
              data={slices}
              dataKey="value"
              nameKey="label"
              innerRadius={56}
              outerRadius={80}
              paddingAngle={2}
              stroke="var(--surface-muted)"
              strokeWidth={1.5}
              isAnimationActive={false}
            >
              {slices.map((s, idx) => (
                <Cell key={`${s.label}-${idx}`} fill={s.color} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[11px] text-[var(--muted)]">Total</span>
          <span className="tabular-nums text-[15px] font-semibold text-[var(--ink)]">
            {formatCompactValue(total, chart.valueColumn)}
          </span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 divide-y divide-[var(--border)]/70" aria-label="Chart legend">
        {slices.map((slice, index) => (
          <li
            key={`${slice.label}-${index}`}
            className="flex items-center justify-between gap-3 px-2 py-2 text-xs"
          >
            <span className="flex min-w-0 items-center gap-2 text-[var(--ink)]">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: slice.color }}
              />
              <span className="truncate font-medium">{slice.label}</span>
            </span>
            <span className="flex shrink-0 items-baseline gap-3 tabular-nums">
              <span className="text-[var(--muted)]">{slice.share}</span>
              <span className="min-w-[4.25rem] text-right font-semibold text-[var(--ink)]" title={slice.fullValue}>
                {slice.formattedValue}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DonutChart({ rows }: { rows: unknown }) {
  const chart = mapRowsToChartData(rows, { limit: 6, aggregateTailAsOther: true });
  if (!chart || chart.total <= 0) return <ChartEmptyState />;
  return (
    <figure className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 sm:p-5" aria-label={`Donut chart: ${chart.title}`}>
      <figcaption className="mb-3 text-[13px] font-semibold text-[var(--ink)]">{chart.title}</figcaption>
      <DonutView chart={chart} />
    </figure>
  );
}
