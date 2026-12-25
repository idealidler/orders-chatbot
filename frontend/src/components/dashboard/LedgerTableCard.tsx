import { useMemo, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  MessageSquare,
  Search,
} from "lucide-react";
import type { DataProfile, MonthlyMetric, ProductMetric, SegmentRegionMetric } from "../../api";
import {
  buildContinuousMonths,
  computeAnnualSummary,
  int,
  money,
  moneyCompact,
  pct,
} from "./helpers";

type TableTab = "products" | "annual" | "matrix";
type ProductSortKey =
  | "product_name"
  | "list_price"
  | "units_sold"
  | "completed_orders"
  | "total_revenue"
  | "returned_revenue"
  | "realization_pct";
type MatrixMode = "revenue" | "rev_per_customer" | "aov" | "orders" | "active";

const MATRIX_LABELS: Record<MatrixMode, string> = {
  revenue: "Revenue",
  rev_per_customer: "Rev / acct",
  aov: "AOV",
  orders: "Orders",
  active: "Active %",
};

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  return `"${raw.replace(/"/g, '""')}"`;
}

export function LedgerTableCard({
  products,
  monthly,
  dataProfile,
  maxOrderDate,
  matrixRows,
  selectedYears,
  selectedSegments,
  selectedRegions,
  onToggleYear,
  onToggleMatrixCell,
  onClearMatrix,
  onAskQuestion,
}: {
  products: ProductMetric[];
  monthly: MonthlyMetric[];
  dataProfile?: DataProfile;
  maxOrderDate: string | null;
  matrixRows: SegmentRegionMetric[];
  selectedYears: number[];
  selectedSegments: string[];
  selectedRegions: string[];
  onToggleYear: (year: number) => void;
  onToggleMatrixCell: (segment: string, region: string) => void;
  onClearMatrix: () => void;
  onAskQuestion: (question: string) => void;
}) {
  const [tab, setTab] = useState<TableTab>("products");
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<ProductSortKey>("total_revenue");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [matrixMode, setMatrixMode] = useState<MatrixMode>("revenue");

  const { points } = useMemo(
    () =>
      buildContinuousMonths(monthly, {
        maxOrderDate,
        spikeDate: dataProfile?.slice_peak_day_date,
        spikeOrders: dataProfile?.slice_peak_day_orders,
      }),
    [monthly, maxOrderDate, dataProfile?.slice_peak_day_date, dataProfile?.slice_peak_day_orders],
  );
  const annualRows = useMemo(() => computeAnnualSummary(points), [points]);

  const enrichedProducts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products
      .map((r) => ({
        ...r,
        realization_pct:
          Number(r.gross_revenue || 0) > 0
            ? (Number(r.total_revenue || 0) / Number(r.gross_revenue || 0)) * 100
            : null,
        return_pct:
          Number(r.gross_revenue || 0) > 0
            ? (Number(r.returned_revenue || 0) / Number(r.gross_revenue || 0)) * 100
            : 0,
      }))
      .filter(
        (r) =>
          !q ||
          r.product_name.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q),
      );
  }, [products, query]);

  const sortedProducts = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    return [...enrichedProducts].sort((a, b) => {
      if (sortKey === "product_name") return a.product_name.localeCompare(b.product_name) * dir;
      return (Number(a[sortKey] ?? -1) - Number(b[sortKey] ?? -1)) * dir;
    });
  }, [enrichedProducts, sortKey, sortDir]);

  const maxRevShare = useMemo(
    () => Math.max(...products.map((r) => Number(r.revenue_share_pct ?? 0)), 1),
    [products],
  );

  function toggleSort(key: ProductSortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "product_name" ? "asc" : "desc");
    }
  }

  function exportCsv() {
    let lines: string[] = [];
    let filename = "order-ledger-products.csv";
    if (tab === "products") {
      lines = [
        ["product_name", "category", "list_price", "units_sold", "completed_orders", "completed_revenue", "revenue_share_pct", "returned_revenue", "realization_pct"].join(","),
        ...sortedProducts.map((r) =>
          [r.product_name, r.category, r.list_price, r.units_sold, r.completed_orders, r.total_revenue, r.revenue_share_pct ?? "", r.returned_revenue, r.realization_pct?.toFixed(2) ?? ""]
            .map(escapeCsvCell)
            .join(","),
        ),
      ];
    } else if (tab === "annual") {
      filename = "order-ledger-annual.csv";
      lines = [
        ["year", "active_months", "completed_revenue", "yoy_pct", "realization_pct", "total_orders", "aov", "cancel_return_pct"].join(","),
        ...annualRows.map((a) =>
          [a.year, a.activeMonths, a.total_revenue, a.yoy_revenue_pct?.toFixed(2) ?? "", a.realization_pct?.toFixed(2) ?? "", a.total_orders, a.aov?.toFixed(2) ?? "", a.cancel_return_pct?.toFixed(2) ?? ""]
            .map(escapeCsvCell)
            .join(","),
        ),
      ];
    } else {
      filename = "order-ledger-segment-region.csv";
      lines = [
        ["segment", "region", "completed_revenue", "gross_revenue", "completed_orders", "total_orders", "aov", "active_customers", "total_customers"].join(","),
        ...matrixRows.map((m) =>
          [m.segment, m.region, m.total_revenue, m.gross_revenue, m.completed_orders, m.total_orders, m.average_order_value ?? "", m.active_customers, m.total_customers]
            .map(escapeCsvCell)
            .join(","),
        ),
      ];
    }
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section aria-label="Detailed ledger tables" className="space-y-3">
      {/* Toolbar mirroring shadcn dashboard-01 pill tabs + right action buttons */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div
          role="tablist"
          aria-label="Detail view"
          className="inline-flex max-w-full w-fit items-center overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-[12.5px]"
        >
          <TabPill active={tab === "products"} onClick={() => setTab("products")}>
            Product
          </TabPill>
          <TabPill active={tab === "annual"} onClick={() => setTab("annual")}>
            Annual rollup
          </TabPill>
          <TabPill active={tab === "matrix"} onClick={() => setTab("matrix")}>
            Segment matrix
          </TabPill>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === "products" && (
            <label className="relative flex h-8 items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--muted)]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter products..."
                className="h-8 w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] pl-8 pr-2.5 text-xs text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)] focus:border-[var(--accent)] sm:w-52"
              />
            </label>
          )}

          {tab === "matrix" && (
            <div className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-[11.5px]">
              {(Object.keys(MATRIX_LABELS) as MatrixMode[]).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setMatrixMode(k)}
                  className={`h-full rounded-md px-2 font-medium transition ${
                    matrixMode === k
                      ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                      : "text-[var(--muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {MATRIX_LABELS[k]}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--surface-subtle)]"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </button>
        </div>
      </div>

      {/* Elevated table card */}
      <div className="ui-card overflow-hidden">
        {tab === "products" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11.5px] font-medium text-[var(--muted)]">
                  <SortTh align="left" active={sortKey === "product_name"} dir={sortDir} onClick={() => toggleSort("product_name")}>
                    Product
                  </SortTh>
                  <th className="px-4 py-2.5 text-left font-medium">Category</th>
                  <SortTh active={sortKey === "list_price"} dir={sortDir} onClick={() => toggleSort("list_price")}>
                    Price
                  </SortTh>
                  <SortTh active={sortKey === "units_sold"} dir={sortDir} onClick={() => toggleSort("units_sold")}>
                    Units
                  </SortTh>
                  <SortTh active={sortKey === "completed_orders"} dir={sortDir} onClick={() => toggleSort("completed_orders")}>
                    Orders
                  </SortTh>
                  <SortTh active={sortKey === "total_revenue"} dir={sortDir} onClick={() => toggleSort("total_revenue")}>
                    Revenue
                  </SortTh>
                  <th className="w-40 px-4 py-2.5 text-left font-medium">Share</th>
                  <SortTh active={sortKey === "returned_revenue"} dir={sortDir} onClick={() => toggleSort("returned_revenue")}>
                    Returned
                  </SortTh>
                  <SortTh active={sortKey === "realization_pct"} dir={sortDir} onClick={() => toggleSort("realization_pct")}>
                    Net %
                  </SortTh>
                  <th className="w-16 px-4 py-2.5 text-right font-medium" aria-label="Query product" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {sortedProducts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-sm text-[var(--muted)]">
                      No products match &ldquo;{query}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  sortedProducts.map((item) => {
                    const share = Number(item.revenue_share_pct ?? 0);
                    const highReturn = item.return_pct >= 12;
                    return (
                      <tr
                        key={item.product_name}
                        className="group transition-colors hover:bg-[var(--surface-muted)]"
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-medium text-[var(--ink)]">{item.product_name}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--ink-secondary)]">
                            {item.category}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                          {money(item.list_price)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                          {int(item.units_sold)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                          {int(item.completed_orders)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--ink)]">
                          {money(item.total_revenue)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                              <div
                                className="h-full rounded-full bg-[var(--chart-1)]"
                                style={{ width: `${Math.max(share > 0 ? 3 : 0, (share / maxRevShare) * 100)}%` }}
                              />
                            </div>
                            <span className="tabular-nums text-xs text-[var(--muted)]">{pct(share)}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {highReturn ? (
                            <span
                              className="inline-flex items-center rounded-full border border-[var(--warn)]/30 bg-[var(--warn-soft)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--warn)]"
                              title={`${pct(item.return_pct)} of gross value returned`}
                            >
                              {moneyCompact(item.returned_revenue)}
                            </span>
                          ) : (
                            <span className="text-[var(--muted)]">{moneyCompact(item.returned_revenue)}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                          {pct(item.realization_pct)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              onAskQuestion(
                                `Show monthly completed revenue and return rate for ${item.product_name}`,
                              )
                            }
                            title={`Ask SQL about ${item.product_name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted)] opacity-60 transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] hover:opacity-100"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "annual" && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11.5px] font-medium text-[var(--muted)]">
                  <th className="px-4 py-2.5 text-left font-medium">Calendar year</th>
                  <th className="px-4 py-2.5 text-right font-medium">Completed rev.</th>
                  <th className="px-4 py-2.5 text-right font-medium">YoY change</th>
                  <th className="px-4 py-2.5 text-right font-medium">Net realization</th>
                  <th className="px-4 py-2.5 text-right font-medium">Orders</th>
                  <th className="px-4 py-2.5 text-right font-medium">AOV</th>
                  <th className="px-4 py-2.5 text-right font-medium">Cancel / return</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {annualRows.map((ar) => {
                  const isSelected = selectedYears.includes(ar.year);
                  return (
                    <tr
                      key={ar.year}
                      onClick={() => onToggleYear(ar.year)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--surface-muted)]"
                      }`}
                    >
                      <td className="px-4 py-3 font-semibold tabular-nums text-[var(--ink)]">
                        {ar.year}
                        {ar.isPartial && (
                          <span className="ml-2 inline-flex rounded-md border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[10.5px] font-normal text-[var(--muted)]">
                            {ar.activeMonths} active mo{ar.activeMonths === 1 ? "" : "s"}
                            {ar.missingMonths > 0 ? `, ${ar.missingMonths} gap` : ""}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-[var(--ink)]">
                        {money(ar.total_revenue)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {ar.yoy_revenue_pct === null ? (
                          <span className="text-xs text-[var(--muted)]">{ar.yoy_label}</span>
                        ) : (
                          <span
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11.5px] font-medium ${
                              ar.yoy_revenue_pct >= 0
                                ? "border-[var(--positive)]/30 bg-[var(--positive-soft)] text-[var(--positive)]"
                                : "border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]"
                            }`}
                          >
                            {ar.yoy_revenue_pct >= 0 ? "+" : "−"}
                            {Math.abs(ar.yoy_revenue_pct).toFixed(1)}% · {ar.yoy_label}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                        {pct(ar.realization_pct)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                        {int(ar.total_orders)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                        {money(ar.aov, 2)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-[var(--ink-secondary)]">
                        {pct(ar.cancel_return_pct)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {tab === "matrix" && (
          <MatrixTable
            rows={matrixRows}
            mode={matrixMode}
            selectedSegments={selectedSegments}
            selectedRegions={selectedRegions}
            onToggleCell={onToggleMatrixCell}
            onClearSelection={onClearMatrix}
          />
        )}
      </div>
    </section>
  );
}

function TabPill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`inline-flex h-7 shrink-0 items-center whitespace-nowrap rounded-md px-3 font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}

function SortTh({
  align = "right",
  active,
  dir,
  onClick,
  children,
}: {
  align?: "left" | "right";
  active: boolean;
  dir: "asc" | "desc";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const Icon = !active ? ArrowUpDown : dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th className={`whitespace-nowrap px-4 py-2.5 font-medium ${align === "right" ? "text-right" : "text-left"}`}>
      <button
        type="button"
        onClick={onClick}
        className={`inline-flex items-center gap-1 transition hover:text-[var(--ink)] ${
          align === "right" ? "flex-row-reverse" : ""
        } ${active ? "text-[var(--ink)]" : ""}`}
      >
        <span>{children}</span>
        <Icon className="h-3 w-3 opacity-65" />
      </button>
    </th>
  );
}

function matrixValue(cell: SegmentRegionMetric | undefined, mode: MatrixMode): number {
  if (!cell) return 0;
  if (mode === "revenue") return Number(cell.total_revenue || 0);
  if (mode === "rev_per_customer") return cell.total_customers > 0 ? Number(cell.total_revenue) / cell.total_customers : 0;
  if (mode === "aov") return Number(cell.average_order_value || 0);
  if (mode === "orders") return Number(cell.completed_orders || 0);
  return cell.total_customers > 0 ? (Number(cell.active_customers) / cell.total_customers) * 100 : 0;
}

function matrixPrimary(cell: SegmentRegionMetric | undefined, mode: MatrixMode): string {
  if (!cell) return "—";
  if (mode === "revenue") return moneyCompact(cell.total_revenue);
  if (mode === "rev_per_customer") return cell.total_customers > 0 ? money(cell.total_revenue / cell.total_customers) : "—";
  if (mode === "aov") return cell.completed_orders > 0 ? money(cell.average_order_value) : "—";
  if (mode === "orders") return int(cell.completed_orders);
  return `${int(cell.active_customers)}/${int(cell.total_customers)}`;
}

function matrixSecondary(cell: SegmentRegionMetric | undefined, mode: MatrixMode): string {
  if (!cell) return "";
  if (mode === "revenue") return `${int(cell.completed_orders)} orders`;
  if (mode === "rev_per_customer") return `${int(cell.total_customers)} accts`;
  if (mode === "aov") return `${int(cell.completed_orders)} orders`;
  if (mode === "orders") return moneyCompact(cell.total_revenue);
  const r = cell.total_customers > 0 ? (cell.active_customers / cell.total_customers) * 100 : 0;
  return `${r.toFixed(0)}% active`;
}

function MatrixTable({
  rows,
  mode,
  selectedSegments,
  selectedRegions,
  onToggleCell,
  onClearSelection,
}: {
  rows: SegmentRegionMetric[];
  mode: MatrixMode;
  selectedSegments: string[];
  selectedRegions: string[];
  onToggleCell: (segment: string, region: string) => void;
  onClearSelection: () => void;
}) {
  const { segments, regions, byKey, rowTotals, colTotals, grand, minV, maxV } = useMemo(() => {
    const segOrder = new Map([["Enterprise", 0], ["Mid-Market", 1], ["SMB", 2]]);
    const segs = Array.from(new Set(rows.map((r) => r.segment))).sort(
      (a, b) => (segOrder.get(a) ?? 9) - (segOrder.get(b) ?? 9),
    );
    const regs = Array.from(new Set(rows.map((r) => r.region)));
    const map = new Map<string, SegmentRegionMetric>();
    for (const r of rows) map.set(`${r.segment}|${r.region}`, r);

    const agg = (items: SegmentRegionMetric[]): SegmentRegionMetric => {
      const total_revenue = items.reduce((s, x) => s + Number(x.total_revenue || 0), 0);
      const gross_revenue = items.reduce((s, x) => s + Number(x.gross_revenue || 0), 0);
      const total_orders = items.reduce((s, x) => s + Number(x.total_orders || 0), 0);
      const completed_orders = items.reduce((s, x) => s + Number(x.completed_orders || 0), 0);
      const total_customers = items.reduce((s, x) => s + Number(x.total_customers || 0), 0);
      const active_customers = items.reduce((s, x) => s + Number(x.active_customers || 0), 0);
      return {
        segment: "",
        region: "",
        total_revenue,
        gross_revenue,
        total_orders,
        completed_orders,
        average_order_value: completed_orders > 0 ? total_revenue / completed_orders : null,
        total_customers,
        active_customers,
      };
    };

    const vals = rows.map((r) => matrixValue(r, mode)).filter((v) => v > 0);
    return {
      segments: segs,
      regions: regs,
      byKey: map,
      rowTotals: new Map(segs.map((s) => [s, agg(rows.filter((r) => r.segment === s))])),
      colTotals: new Map(regs.map((g) => [g, agg(rows.filter((r) => r.region === g))])),
      grand: agg(rows),
      minV: vals.length ? Math.min(...vals) : 0,
      maxV: vals.length ? Math.max(...vals) : 1,
    };
  }, [rows, mode]);

  if (!segments.length) {
    return <div className="p-8 text-center text-sm text-[var(--muted)]">No segment or region data.</div>;
  }

  const hasMatrixFilter = selectedSegments.length > 0 || selectedRegions.length > 0;

  return (
    <div className="overflow-x-auto">
      {hasMatrixFilter && (
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-4 py-2 text-xs">
          <span className="text-[var(--ink)]">
            Filtered to{" "}
            <strong>{selectedSegments.length ? selectedSegments.join(", ") : "All segments"}</strong>{" "}
            ×{" "}
            <strong>{selectedRegions.length ? selectedRegions.join(", ") : "All regions"}</strong>
          </span>
          <button
            type="button"
            onClick={onClearSelection}
            className="font-medium text-[var(--accent-ink)] hover:underline"
          >
            Clear filter
          </button>
        </div>
      )}
      <table className="w-full min-w-[660px] border-collapse text-[13px]">
        <thead>
          <tr className="border-b border-[var(--border)] bg-[var(--surface-muted)] text-[11.5px] font-medium text-[var(--muted)]">
            <th className="w-36 px-4 py-2.5 text-left font-medium">Segment</th>
            {regions.map((r) => (
              <th key={r} className="px-3 py-2.5 text-right font-medium">{r}</th>
            ))}
            <th className="w-36 border-l border-[var(--border)] px-4 py-2.5 text-right font-semibold text-[var(--ink)]">
              Total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border)]">
          {segments.map((seg) => (
            <tr key={seg}>
              <td className="px-4 py-3 font-medium text-[var(--ink)]">{seg}</td>
              {regions.map((reg) => {
                const cell = byKey.get(`${seg}|${reg}`);
                const val = matrixValue(cell, mode);
                const norm =
                  val <= 0 ? 0 : mode === "aov" || mode === "active"
                    ? (val - minV) / Math.max(maxV - minV, 1e-6)
                    : val / Math.max(maxV, 1);
                const segMatch = selectedSegments.length === 0 || selectedSegments.includes(seg);
                const regMatch = selectedRegions.length === 0 || selectedRegions.includes(reg);
                const selected =
                  hasMatrixFilter &&
                  selectedSegments.includes(seg) &&
                  selectedRegions.includes(reg);
                const dimmed = hasMatrixFilter && !(segMatch && regMatch);
                return (
                  <td key={reg} className="p-1.5">
                    <button
                      type="button"
                      onClick={() => onToggleCell(seg, reg)}
                      aria-pressed={selected}
                      className={`flex w-full flex-col items-end rounded-lg px-3 py-2 text-right transition ${
                        selected
                          ? "ring-2 ring-[var(--accent)]"
                          : "hover:ring-1 hover:ring-[var(--border-strong)]"
                      } ${dimmed ? "opacity-40 hover:opacity-80" : "opacity-100"}`}
                      style={{
                        backgroundColor: `color-mix(in srgb, var(--chart-1) ${Math.round(norm * 22)}%, var(--surface-muted))`,
                      }}
                    >
                      <span className="tabular-nums font-semibold text-[var(--ink)]">
                        {matrixPrimary(cell, mode)}
                      </span>
                      <span className="tabular-nums text-[11px] text-[var(--muted)]">
                        {matrixSecondary(cell, mode)}
                      </span>
                    </button>
                  </td>
                );
              })}
              <td className="border-l border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3 text-right">
                <div className="tabular-nums font-semibold text-[var(--ink)]">
                  {matrixPrimary(rowTotals.get(seg), mode)}
                </div>
                <div className="tabular-nums text-[11px] text-[var(--muted)]">
                  {matrixSecondary(rowTotals.get(seg), mode)}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t border-[var(--border)] bg-[var(--surface-muted)]">
            <td className="px-4 py-2.5 text-xs font-semibold text-[var(--ink)]">Total</td>
            {regions.map((reg) => (
              <td key={reg} className="px-4 py-2.5 text-right">
                <div className="tabular-nums text-[12.5px] font-semibold text-[var(--ink)]">
                  {matrixPrimary(colTotals.get(reg), mode)}
                </div>
                <div className="tabular-nums text-[11px] text-[var(--muted)]">
                  {matrixSecondary(colTotals.get(reg), mode)}
                </div>
              </td>
            ))}
            <td className="border-l border-[var(--border)] px-4 py-2.5 text-right">
              <div className="tabular-nums text-[12.5px] font-semibold text-[var(--ink)]">
                {matrixPrimary(grand, mode)}
              </div>
              <div className="tabular-nums text-[11px] text-[var(--muted)]">
                {matrixSecondary(grand, mode)}
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
