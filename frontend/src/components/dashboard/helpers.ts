import type { MonthlyMetric } from "../../api";

export function money(value: number | null | undefined, maxDecimals = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `$${value.toLocaleString(undefined, {
    minimumFractionDigits: maxDecimals,
    maximumFractionDigits: maxDecimals,
  })}`;
}

export function moneyCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  return `${sign}$${abs.toLocaleString(undefined, { notation: "compact", maximumFractionDigits: abs >= 1000 && abs < 1_000_000 ? 1 : 2 })}`;
}

export function int(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString();
}

export function pct(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}%`;
}

export function formatMonthShort(isoDate: string): string {
  const [y, m] = isoDate.slice(0, 7).split("-").map(Number);
  if (!y || !m) return isoDate;
  const mon = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
  return `${mon} '${String(y).slice(2)}`;
}

export function formatMonthAxis(isoDate: string): string {
  const [y, m] = isoDate.slice(0, 7).split("-").map(Number);
  if (!y || !m) return isoDate;
  const yy = `'${String(y).slice(2)}`;
  if (m === 1) return String(y);
  const mon = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "short" });
  return `${mon} ${yy}`;
}

export function formatMonthLong(isoDate: string): string {
  const [y, m] = isoDate.slice(0, 7).split("-").map(Number);
  if (!y || !m) return isoDate;
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function formatDateShort(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export type ContinuousMonthPoint = MonthlyMetric & {
  year: number;
  month: number;
  isGap: boolean;
  isPartial: boolean;
  isSpike: boolean;
  leakage_revenue: number;
};

function ymKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** Compute a simple median of finite numbers. */
export function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/** Expand sparse monthly rows onto a continuous calendar grid so missing months
 * render as honest zero-height gaps instead of silently compressing time. */
export function buildContinuousMonths(
  rows: MonthlyMetric[],
  options?: {
    maxOrderDate?: string | null;
    spikeDate?: string | null;
    spikeOrders?: number;
  },
): {
  points: ContinuousMonthPoint[];
  gapMonths: string[];
  spikeMonthKey: string | null;
} {
  if (!rows.length) return { points: [], gapMonths: [], spikeMonthKey: null };

  const byMonth = new Map<string, MonthlyMetric>();
  for (const r of rows) {
    byMonth.set(r.order_month.slice(0, 7), r);
  }

  const keys = Array.from(byMonth.keys()).sort();
  const [startY, startM] = keys[0].split("-").map(Number);
  const [endY, endM] = keys[keys.length - 1].split("-").map(Number);

  const nonGapRevs = rows.map((r) => Number(r.total_revenue || 0)).filter((v) => v > 0);
  const medRev = median(nonGapRevs);
  const nonGapOrders = rows.map((r) => Number(r.total_orders || 0)).filter((v) => v > 0);
  const medOrders = median(nonGapOrders);

  const maxDate = options?.maxOrderDate ? options.maxOrderDate.slice(0, 10) : null;
  const maxDayOfMonth = maxDate ? Number(maxDate.slice(8, 10)) : 31;
  const maxYm = maxDate ? maxDate.slice(0, 7) : null;
  const daysInLastMonth = new Date(endY, endM, 0).getDate();

  const spikeYm =
    options?.spikeDate && (options?.spikeOrders ?? 0) >= 25
      ? options.spikeDate.slice(0, 7)
      : null;

  const points: ContinuousMonthPoint[] = [];
  const gapMonths: string[] = [];
  let spikeMonthKey: string | null = null;

  let y = startY;
  let m = startM;
  while (y < endY || (y === endY && m <= endM)) {
    const ym = `${y}-${String(m).padStart(2, "0")}`;
    const existing = byMonth.get(ym);
    if (existing) {
      const totalRev = Number(existing.total_revenue || 0);
      const grossRev = Number(existing.gross_revenue || 0);
      const totalOrders = Number(existing.total_orders || 0);
      const isStatisticalSpike =
        (medRev > 0 && totalRev >= medRev * 2.1 && totalOrders >= 20) ||
        (medOrders > 0 && totalOrders >= medOrders * 2.1 && totalOrders >= 20);
      const isPeakDaySpike =
        spikeYm === ym &&
        totalOrders > 0 &&
        (options?.spikeOrders ?? 0) / totalOrders >= 0.4;
      const isSpike = isStatisticalSpike || isPeakDaySpike;
      if (isSpike) spikeMonthKey = ymKey(y, m);

      const isPartial =
        maxYm === ym &&
        (maxDayOfMonth < daysInLastMonth - 1 || existing.processing_orders / Math.max(totalOrders, 1) >= 0.4);

      points.push({
        ...existing,
        order_month: ymKey(y, m),
        total_revenue: totalRev,
        gross_revenue: grossRev,
        year: y,
        month: m,
        isGap: false,
        isPartial,
        isSpike,
        leakage_revenue: Math.max(0, grossRev - totalRev),
      });
    } else {
      const key = ymKey(y, m);
      gapMonths.push(key);
      points.push({
        order_month: key,
        year: y,
        month: m,
        total_revenue: 0,
        gross_revenue: 0,
        total_orders: 0,
        completed_orders: 0,
        cancelled_orders: 0,
        returned_orders: 0,
        processing_orders: 0,
        average_order_value: null,
        cancel_return_rate_pct: null,
        isGap: true,
        isPartial: false,
        isSpike: false,
        leakage_revenue: 0,
      });
    }

    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }

  return { points, gapMonths, spikeMonthKey };
}

export type AnnualRow = {
  year: number;
  activeMonths: number;
  missingMonths: number;
  firstMonth: number;
  lastMonth: number;
  isPartial: boolean;
  total_revenue: number;
  gross_revenue: number;
  total_orders: number;
  completed_orders: number;
  cancelled_orders: number;
  returned_orders: number;
  processing_orders: number;
  aov: number | null;
  realization_pct: number | null;
  cancel_return_pct: number | null;
  yoy_revenue_pct: number | null;
  yoy_label: string;
};

/** Roll monthly rows into yearly ledger rows with honest same-period YoY deltas
 * whenever a year is partial (so Jan-Dec isn't naively compared to Feb-Dec). */
export function computeAnnualSummary(points: ContinuousMonthPoint[]): AnnualRow[] {
  const byYear = new Map<number, ContinuousMonthPoint[]>();
  for (const p of points) {
    if (!byYear.has(p.year)) byYear.set(p.year, []);
    byYear.get(p.year)!.push(p);
  }

  const years = Array.from(byYear.keys()).sort((a, b) => a - b);
  const rows: AnnualRow[] = years.map((year) => {
    const pts = byYear.get(year)!;
    const active = pts.filter((p) => !p.isGap);
    const monthsSet = new Set(active.map((p) => p.month));
    const firstMonth = active.length ? Math.min(...active.map((p) => p.month)) : 1;
    const lastMonth = active.length ? Math.max(...active.map((p) => p.month)) : 12;
    const missingMonths = pts.filter((p) => p.isGap).length;
    const isPartial =
      active.length < 12 || missingMonths > 0 || active.some((p) => p.isPartial);

    const total_revenue = active.reduce((s, p) => s + Number(p.total_revenue || 0), 0);
    const gross_revenue = active.reduce((s, p) => s + Number(p.gross_revenue || 0), 0);
    const total_orders = active.reduce((s, p) => s + Number(p.total_orders || 0), 0);
    const completed_orders = active.reduce((s, p) => s + Number(p.completed_orders || 0), 0);
    const cancelled_orders = active.reduce((s, p) => s + Number(p.cancelled_orders || 0), 0);
    const returned_orders = active.reduce((s, p) => s + Number(p.returned_orders || 0), 0);
    const processing_orders = active.reduce((s, p) => s + Number(p.processing_orders || 0), 0);

    let yoy_revenue_pct: number | null = null;
    let yoy_label = "Baseline";

    const prevPts = byYear.get(year - 1);
    if (prevPts && monthsSet.size > 0) {
      const prevActive = prevPts.filter((p) => !p.isGap && monthsSet.has(p.month));
      const currComparable = active.filter((p) =>
        prevActive.some((prev) => prev.month === p.month),
      );
      if (prevActive.length > 0 && currComparable.length === active.length && active.length === 12) {
        const prevSum = prevActive.reduce((s, p) => s + Number(p.total_revenue || 0), 0);
        if (prevSum > 0) {
          yoy_revenue_pct = ((total_revenue - prevSum) / prevSum) * 100;
          yoy_label = `vs ${year - 1}`;
        }
      } else if (prevActive.length > 0) {
        const prevSum = prevActive.reduce((s, p) => s + Number(p.total_revenue || 0), 0);
        const currSum = currComparable.reduce((s, p) => s + Number(p.total_revenue || 0), 0);
        if (prevSum > 0) {
          yoy_revenue_pct = ((currSum - prevSum) / prevSum) * 100;
          yoy_label = `${prevActive.length}m match`;
        }
      } else {
        yoy_label = "—";
      }
    }

    return {
      year,
      activeMonths: active.length,
      missingMonths,
      firstMonth,
      lastMonth,
      isPartial,
      total_revenue,
      gross_revenue,
      total_orders,
      completed_orders,
      cancelled_orders,
      returned_orders,
      processing_orders,
      aov: completed_orders > 0 ? total_revenue / completed_orders : null,
      realization_pct: gross_revenue > 0 ? (total_revenue / gross_revenue) * 100 : null,
      cancel_return_pct:
        total_orders > 0 ? ((cancelled_orders + returned_orders) / total_orders) * 100 : null,
      yoy_revenue_pct,
      yoy_label,
    };
  });

  return rows;
}
