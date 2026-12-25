import { CheckCircle2, Clock3, RotateCcw, XCircle } from "lucide-react";
import {
  Bar,
  BarChart,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DashboardKpi } from "../../api";
import { int, money, moneyCompact, pct } from "./helpers";

export function RevenueBridge({ kpi }: { kpi: DashboardKpi }) {
  const gross = Math.max(Number(kpi.gross_revenue || 0), 0);
  const completed = Math.max(Number(kpi.total_revenue || 0), 0);
  const returned = Math.max(Number(kpi.returned_revenue || 0), 0);
  const cancelled = Math.max(Number(kpi.cancelled_revenue || 0), 0);
  const processing =
    kpi.processing_revenue !== undefined
      ? Math.max(Number(kpi.processing_revenue || 0), 0)
      : Math.max(0, gross - completed - returned - cancelled);

  const safeGross = gross || 1;
  const realizationPct = gross > 0 ? (completed / gross) * 100 : 0;
  const activationPct =
    kpi.total_customers > 0 ? (kpi.active_customers / kpi.total_customers) * 100 : 0;
  const retVsCanc = cancelled > 0 ? `${(returned / cancelled).toFixed(1)}×` : null;

  const statusRows = [
    {
      label: "Completed",
      value: completed,
      share: (completed / safeGross) * 100,
      orders: kpi.completed_orders,
      color: "var(--series-completed)",
      icon: CheckCircle2,
      note: "Recognized revenue",
    },
    {
      label: "Returned",
      value: returned,
      share: (returned / safeGross) * 100,
      orders: kpi.returned_orders,
      color: "var(--series-returned)",
      icon: RotateCcw,
      note: "RMA reversals",
    },
    {
      label: "Cancelled",
      value: cancelled,
      share: (cancelled / safeGross) * 100,
      orders: kpi.cancelled_orders,
      color: "var(--series-cancelled)",
      icon: XCircle,
      note: "Voided before ship",
    },
    {
      label: "Processing",
      value: processing,
      share: (processing / safeGross) * 100,
      orders: kpi.processing_orders,
      color: "var(--series-processing)",
      icon: Clock3,
      note: "Open pipeline",
    },
  ];

  const barData = [
    { name: "Gross", value: gross, color: "var(--chart-2)" },
    { name: "Completed", value: completed, color: "var(--series-completed)" },
    { name: "Returned", value: returned, color: "var(--series-returned)" },
    { name: "Cancelled", value: cancelled, color: "var(--series-cancelled)" },
    { name: "Processing", value: processing, color: "var(--series-processing)" },
  ];

  return (
    <section aria-label="Gross-to-net revenue reconciliation" className="ui-card flex h-full flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
            Gross-to-net reconciliation
          </h2>
          <p className="mt-0.5 text-[12.5px] text-[var(--muted)]">
            {pct(realizationPct)} of gross order value realized
            {retVsCanc ? ` · returns exceed cancellations by ${retVsCanc}` : ""}
          </p>
        </div>
        <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[11.5px] font-medium tabular-nums text-[var(--ink)]">
          Gross {moneyCompact(gross)}
        </span>
      </div>

      {/* Tremor-style segmented tracker bar */}
      <div className="px-5 pt-4 sm:px-6">
        <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
          {statusRows.map((s) => (
            <div
              key={s.label}
              style={{ width: `${s.share}%`, backgroundColor: s.color }}
              title={`${s.label}: ${money(s.value)} (${pct(s.share)})`}
            />
          ))}
        </div>
      </div>

      {/* Compact Recharts magnitude bar comparison with direct data labels */}
      <div className="h-[175px] w-full min-w-0 px-3 pt-2 sm:px-5">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart data={barData} margin={{ top: 24, right: 12, left: 2, bottom: 0 }}>
            <XAxis
              dataKey="name"
              axisLine={false}
              tickLine={false}
              tick={{ fontSize: 11.5, fill: "var(--muted)" }}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={52}
              tickFormatter={(v: number) => moneyCompact(v)}
            />
            <Tooltip
              cursor={{ fill: "var(--surface-subtle)", fillOpacity: 0.6 }}
              content={<BridgeTooltip gross={gross} />}
            />
            <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={48} isAnimationActive={false}>
              {barData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
              <LabelList
                dataKey="value"
                position="top"
                offset={6}
                formatter={(v) => moneyCompact(typeof v === "number" ? v : Number(v))}
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  fill: "var(--ink)",
                  fontVariantNumeric: "tabular-nums lining-nums",
                }}
              />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Clean status breakdown rows */}
      <div className="mt-1 grid flex-1 grid-cols-1 divide-y divide-[var(--border)] border-t border-[var(--border)] sm:grid-cols-2 sm:divide-y-0">
        {statusRows.map((s, idx) => {
          const Icon = s.icon;
          return (
            <div
              key={s.label}
              className={`flex items-center justify-between gap-3 px-5 py-3 sm:px-6 ${
                idx < 2 ? "sm:border-b sm:border-[var(--border)]" : ""
              } ${idx % 2 === 1 ? "sm:border-l sm:border-[var(--border)]" : ""}`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" style={{ color: s.color }} />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--ink)]">{s.label}</div>
                  <div className="text-[11px] tabular-nums text-[var(--muted)]">
                    {int(s.orders)} orders
                  </div>
                </div>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-[12.5px] font-semibold text-[var(--ink)]">{moneyCompact(s.value)}</div>
                <div className="text-[11px] text-[var(--muted)]">{pct(s.share)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Account reach footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)] px-5 py-2.5 text-xs sm:px-6">
        <span className="text-[var(--muted)]">Customer accounts</span>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
          <span className="text-[var(--ink)]">
            <strong className="font-semibold">{int(kpi.total_customers)}</strong>{" "}
            <span className="text-[var(--muted)]">registered</span>
          </span>
          <span className="text-[var(--ink)]">
            <strong className="font-semibold">{int(kpi.active_customers)}</strong>{" "}
            <span className="text-[var(--muted)]">active ({pct(activationPct, 0)})</span>
          </span>
          <span className="text-[var(--ink)]">
            <strong className="font-semibold">{int(kpi.zero_order_customers)}</strong>{" "}
            <span className="text-[var(--muted)]">zero orders</span>
          </span>
        </div>
      </div>
    </section>
  );
}

function BridgeTooltip({
  active,
  payload,
  gross,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: { name: string; value: number; color: string } }>;
  gross: number;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const share = gross > 0 ? (item.value / gross) * 100 : 0;
  return (
    <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 text-xs shadow-lg">
      <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
        <span>{item.name}</span>
      </div>
      <div className="mt-1 tabular-nums text-[var(--ink-secondary)]">
        {money(item.value)} <span className="text-[var(--muted)]">({pct(share)})</span>
      </div>
    </div>
  );
}
