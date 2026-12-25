import { useMemo, useState } from "react";
import { Armchair, Headphones, Laptop } from "lucide-react";
import type { CategoryMetric } from "../../api";
import { int, moneyCompact, pct } from "./helpers";

type MixMode = "revenue" | "units";

function categoryIcon(category: string) {
  if (/electron/i.test(category)) return Laptop;
  if (/furnit/i.test(category)) return Armchair;
  return Headphones;
}

export function CategoryMix({
  rows,
  selectedCategories,
  onToggleCategory,
  onClearCategories,
}: {
  rows: CategoryMetric[];
  selectedCategories: string[];
  onToggleCategory: (category: string) => void;
  onClearCategories: () => void;
}) {
  const [mode, setMode] = useState<MixMode>("revenue");

  const totals = useMemo(() => {
    const rev = rows.reduce((s, r) => s + Number(r.total_revenue || 0), 0);
    const units = rows.reduce((s, r) => s + Number(r.units_sold || 0), 0);
    return { rev, units };
  }, [rows]);

  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) =>
        mode === "revenue"
          ? Number(b.total_revenue || 0) - Number(a.total_revenue || 0)
          : Number(b.units_sold || 0) - Number(a.units_sold || 0),
      ),
    [rows, mode],
  );

  const maxShare = useMemo(() => {
    if (!sorted.length) return 100;
    const top = sorted[0];
    return mode === "revenue"
      ? totals.rev > 0
        ? (Number(top.total_revenue || 0) / totals.rev) * 100
        : 100
      : totals.units > 0
        ? (Number(top.units_sold || 0) / totals.units) * 100
        : 100;
  }, [sorted, mode, totals]);

  const leadRev = useMemo(
    () => [...rows].sort((a, b) => Number(b.total_revenue) - Number(a.total_revenue))[0],
    [rows],
  );
  const leadUnits = useMemo(
    () => [...rows].sort((a, b) => Number(b.units_sold) - Number(a.units_sold))[0],
    [rows],
  );

  return (
    <section aria-label="Category mix" className="ui-card flex h-full flex-col overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border)] px-5 py-4 sm:px-6">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Category breakdown
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">
            Click a category to filter all metrics
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Category breakdown metric"
          className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs"
        >
          {(
            [
              ["revenue", "Revenue"],
              ["units", "Units"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => setMode(key)}
              className={`h-full rounded-md px-2.5 font-medium transition ${
                mode === key
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tremor BarList */}
      <div className="flex-1 space-y-3 p-5 sm:p-6">
        {!sorted.length || totals.rev <= 0 ? (
          <div className="flex h-44 items-center justify-center text-sm text-[var(--muted)]">
            No category data matches the current filters.
          </div>
        ) : (
          sorted.map((row) => {
            const Icon = categoryIcon(row.category);
            const rev = Number(row.total_revenue || 0);
            const gross = Number(row.gross_revenue || 0);
            const units = Number(row.units_sold || 0);
            const revShare = totals.rev > 0 ? (rev / totals.rev) * 100 : 0;
            const unitShare = totals.units > 0 ? (units / totals.units) * 100 : 0;
            const activeShare = mode === "revenue" ? revShare : unitShare;
            const widthPct = maxShare > 0 ? (activeShare / maxShare) * 100 : 0;
            const avgUnit = units > 0 ? rev / units : null;
            const realization = gross > 0 ? (rev / gross) * 100 : null;
            const isSelected = selectedCategories.includes(row.category);
            const isDimmed = selectedCategories.length > 0 && !isSelected;

            return (
              <button
                key={row.category}
                type="button"
                onClick={() => onToggleCategory(row.category)}
                aria-pressed={isSelected}
                className={`group block w-full rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]"
                    : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]"
                } ${isDimmed ? "opacity-50 hover:opacity-85" : "opacity-100"}`}
              >
                <div className="flex items-center gap-3">
                  <div className="relative flex h-9 min-w-0 flex-1 items-center overflow-hidden rounded-lg bg-[var(--surface-subtle)] px-3">
                    {/* Tremor tinted proportional bar fill — isolated from right metric column */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 rounded-lg transition-all duration-300"
                      style={{
                        width: `${Math.max(activeShare > 0 ? 4 : 0, widthPct)}%`,
                        backgroundColor:
                          mode === "revenue"
                            ? "color-mix(in srgb, var(--chart-1) 20%, transparent)"
                            : "color-mix(in srgb, var(--chart-5) 22%, transparent)",
                      }}
                    />
                    <span className="relative z-10 inline-flex items-center gap-2 truncate text-[13px] font-medium text-[var(--ink)]">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--muted)]" />
                      {row.category}
                    </span>
                  </div>
                  <span className="w-16 shrink-0 text-right tabular-nums text-[13px] font-semibold text-[var(--ink)]">
                    {mode === "revenue" ? moneyCompact(rev) : `${int(units)} u`}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-0.5 text-[11.5px] tabular-nums text-[var(--muted)]">
                  <span>
                    Rev <strong className="font-medium text-[var(--ink-secondary)]">{pct(revShare)}</strong>
                    <span className="mx-1.5 opacity-40">/</span>
                    Units <strong className="font-medium text-[var(--ink-secondary)]">{pct(unitShare)}</strong>
                  </span>
                  <span>
                    {avgUnit !== null ? `$${Math.round(avgUnit)}/u` : "—"}
                    <span className="mx-1.5 opacity-40">/</span>
                    {pct(realization, 0)} net
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Insight footer */}
      {leadRev && leadUnits && leadRev.category !== leadUnits.category && (
        <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)] px-5 py-2.5 text-xs text-[var(--muted)] sm:px-6">
          <span>
            <strong className="font-medium text-[var(--ink)]">{leadRev.category}</strong> leads revenue (
            {pct(totals.rev > 0 ? (Number(leadRev.total_revenue) / totals.rev) * 100 : 0)}) while{" "}
            <strong className="font-medium text-[var(--ink)]">{leadUnits.category}</strong> leads units (
            {pct(totals.units > 0 ? (Number(leadUnits.units_sold) / totals.units) * 100 : 0)}).
          </span>
          {selectedCategories.length > 0 && (
            <button
              type="button"
              onClick={onClearCategories}
              className="shrink-0 font-medium text-[var(--accent-ink)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </section>
  );
}
