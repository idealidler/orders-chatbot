export function timeLabel(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function formatColumnName(column: string) {
  return column
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
    .replace(/\bId\b/g, "ID")
    .replace(/\bSk\b/g, "SK")
    .replace(/\bAov\b/g, "AOV")
    .replace(/\bLtv\b/g, "LTV")
    .replace(/\bPct\b/g, "%");
}

// Numeric dimensions (year, month, id, etc.) must never receive thousands
// separators ("2,024" is not a year) or be selected as the primary KPI metric.
const DIMENSION_COLUMN_PATTERN = /(^|_)(year|month|day|quarter|id|num|number)$/i;

// Monetary columns rendered with a leading $ and at most one decimal place.
const CURRENCY_COLUMN_PATTERN = /revenue|price|amount|cost|sales|aov|order_value|lifetime_value|\bltv\b/i;

// Percentage/share/ratio columns — formatted with trailing % and deprioritized
// relative to absolute currency/count columns when selecting a donut/bar metric.
const PERCENT_COLUMN_PATTERN = /(pct|percent|percentage|share|ratio|rate)$/i;

const TIME_COLUMN_PATTERN = /(^|_)(date|year|month|quarter|week|period)$/i;

export function isCurrencyColumn(column: string): boolean {
  return CURRENCY_COLUMN_PATTERN.test(column) && !PERCENT_COLUMN_PATTERN.test(column);
}

export function isPercentColumn(column: string): boolean {
  return PERCENT_COLUMN_PATTERN.test(column);
}

export function isDimensionColumn(column: string): boolean {
  return DIMENSION_COLUMN_PATTERN.test(column);
}

export function isTimeSeriesColumn(column: string): boolean {
  return TIME_COLUMN_PATTERN.test(column);
}

export function formatValue(value: unknown, column: string) {
  if (value === null || value === undefined) return "—";
  if (typeof value === "number") {
    if (DIMENSION_COLUMN_PATTERN.test(column)) {
      return Math.round(value).toString();
    }
    if (isPercentColumn(column)) {
      return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
    }
    if (isCurrencyColumn(column)) {
      return `$${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}`;
    }
    return value.toLocaleString(undefined, {
      maximumFractionDigits: 2,
    });
  }
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (column.endsWith("_date") && typeof value === "string") {
    const date = new Date(`${value}T00:00:00`);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    }
  }
  return String(value);
}

/** Compact formatting for axis scale labels (e.g. "$1.2M"), matching formatValue. */
export function formatCompactValue(value: number, column: string) {
  if (isPercentColumn(column)) {
    return `${value.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`;
  }
  const formatted = value.toLocaleString(undefined, { maximumFractionDigits: 1, notation: "compact" });
  return isCurrencyColumn(column) ? `$${formatted}` : formatted;
}

function isMeasure(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Pick the primary metric column for a row, preferring absolute currency/count
 * columns over percentage/share columns so totals like DonutChart show $4.2M
 * instead of 100%. */
export function pickMetricColumn(row: Record<string, unknown>): string | null {
  const entries = Object.entries(row);
  if (!entries.length) return null;
  const numericEntries = entries.filter(([, value]) => isMeasure(value));
  const nonDimension = numericEntries.filter(([column]) => !DIMENSION_COLUMN_PATTERN.test(column));
  const absoluteMetrics = nonDimension.filter(([column]) => !PERCENT_COLUMN_PATTERN.test(column));
  if (absoluteMetrics.length) return absoluteMetrics[0][0];
  if (nonDimension.length) return nonDimension[nonDimension.length - 1][0];
  if (numericEntries.length) return numericEntries[numericEntries.length - 1][0];
  return entries[entries.length - 1][0];
}

export type SqlContextInfo = {
  sourceTable: string | null;
  statusScope: { label: string; tone: "accent" | "neutral" } | null;
  followUps: string[];
};

/** Deterministically derive trust badges and zero-cost contextual follow-up
 * suggestions directly from the verified SQL string. */
export function parseSqlContext(sql: string, rowCount: number): SqlContextInfo {
  const lowered = sql.toLowerCase();
  let sourceTable: string | null = null;
  if (/\bobt_orders\b/.test(lowered)) sourceTable = "obt_orders";
  else if (/\bdim_customers\b/.test(lowered)) sourceTable = "dim_customers";

  let statusScope: SqlContextInfo["statusScope"] = null;
  if (sourceTable === "obt_orders") {
    const hasCompleted = /\bis_completed_order\b|\bcompleted_revenue\b|'completed'/.test(lowered);
    const hasOtherStatus = /'cancelled'|'returned'|'processing'/.test(lowered);
    if (hasCompleted && !hasOtherStatus && !/group by\s+order_status/.test(lowered)) {
      statusScope = { label: "Completed orders", tone: "accent" };
    } else if (/order_status\s*=\s*'returned'/.test(lowered)) {
      statusScope = { label: "Returned orders", tone: "neutral" };
    } else if (/order_status\s*=\s*'cancelled'/.test(lowered)) {
      statusScope = { label: "Cancelled orders", tone: "neutral" };
    } else if (/order_status\s*=\s*'processing'/.test(lowered)) {
      statusScope = { label: "Processing orders", tone: "neutral" };
    } else {
      statusScope = { label: "All order statuses", tone: "neutral" };
    }
  } else if (sourceTable === "dim_customers" && /\bcompleted_revenue\b/.test(lowered)) {
    statusScope = { label: "Completed orders", tone: "accent" };
  }

  const followUps: string[] = [];
  if (sourceTable === "obt_orders") {
    if (rowCount === 0) {
      followUps.push("Try 2025 instead", "Show revenue by year");
    } else {
      const hasYearFilter = /202[0-9]-01-01|extract\s*\(\s*year/.test(lowered);
      const hasCategory = /\bcategory\b/.test(lowered);
      const hasRegion = /\bregion\b/.test(lowered);
      if (statusScope?.label === "Completed orders") {
        followUps.push("Include all order statuses");
      }
      if (!hasYearFilter && rowCount >= 1) {
        followUps.push("Now just for 2025");
      }
      if (!hasCategory && followUps.length < 3) {
        followUps.push("Break that down by category");
      } else if (!hasRegion && followUps.length < 3) {
        followUps.push("Break that down by region");
      }
    }
  } else if (sourceTable === "dim_customers") {
    if (!/\bsegment\b/.test(lowered)) followUps.push("Break down by segment");
    if (!/\bregion\b/.test(lowered)) followUps.push("Break down by region");
    if (!/has_placed_order/.test(lowered) && followUps.length < 3) {
      followUps.push("Which customers have never ordered?");
    }
  }

  return { sourceTable, statusScope, followUps: followUps.slice(0, 3) };
}
