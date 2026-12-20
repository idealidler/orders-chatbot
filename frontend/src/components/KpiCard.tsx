import { useState } from "react";
import { formatColumnName, formatValue, pickMetricColumn } from "../utils/format";
import { ChartEmptyState } from "./ChartEmptyState";
import { CheckIcon, CopyIcon } from "./icons";

export function KpiCard({ rows }: { rows?: unknown }) {
  const [copied, setCopied] = useState(false);

  const row =
    Array.isArray(rows) && rows[0] && typeof rows[0] === "object" && !Array.isArray(rows[0])
      ? (rows[0] as Record<string, unknown>)
      : null;
  if (!row) return <ChartEmptyState />;

  const entries = Object.entries(row);
  if (!entries.length) return <ChartEmptyState />;

  const primaryCol = pickMetricColumn(row);
  const primaryVal = primaryCol ? row[primaryCol] : undefined;
  if (!primaryCol || primaryVal === undefined || primaryVal === null) return <ChartEmptyState />;

  const formattedPrimary = formatValue(primaryVal, primaryCol);
  const secondaryEntries = entries.filter(([col, val]) => col !== primaryCol && val !== null && val !== undefined);

  function copyPrimary() {
    void navigator.clipboard?.writeText(formattedPrimary);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <section
      className="group relative rounded-lg border border-[var(--border)] border-l-3 border-l-[var(--accent)] bg-[var(--surface-subtle)]/55 px-5 py-4"
      aria-label={formatColumnName(primaryCol)}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-[var(--muted)]">{formatColumnName(primaryCol)}</p>
        <button
          type="button"
          onClick={copyPrimary}
          aria-label={copied ? "Copied value" : "Copy value"}
          title={copied ? "Copied" : "Copy value"}
          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--muted)] opacity-0 transition hover:bg-[var(--surface)] hover:text-[var(--ink)] focus:opacity-100 group-hover:opacity-100"
        >
          {copied ? <CheckIcon width={13} height={13} /> : <CopyIcon width={13} height={13} />}
        </button>
      </div>
      <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums text-[var(--ink)] sm:text-4xl">
        {formattedPrimary}
      </p>
      {secondaryEntries.length > 0 && (
        <dl className="mt-3.5 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-[var(--border)] pt-3 sm:grid-cols-3">
          {secondaryEntries.map(([col, val]) => (
            <div key={col} className="min-w-0">
              <dt className="truncate text-[11px] text-[var(--muted)]">{formatColumnName(col)}</dt>
              <dd className="mt-0.5 text-sm font-semibold tabular-nums text-[var(--ink)]">
                {formatValue(val, col)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
