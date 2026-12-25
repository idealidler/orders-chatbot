import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Download } from "lucide-react";
import { formatColumnName, formatValue } from "../utils/format";

const PAGE_SIZE = 10;

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? "" : String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function compareCells(a: unknown, b: unknown): number {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return String(a).localeCompare(String(b), undefined, { numeric: true });
}

export function ResultTable({ rows, truncated = false }: { rows: Record<string, unknown>[]; truncated?: boolean }) {
  const [sort, setSort] = useState<{ column: string; direction: "asc" | "desc" } | null>(null);
  const [page, setPage] = useState(0);

  const columns = useMemo(() => (rows.length > 0 ? Object.keys(rows[0]) : []), [rows]);
  const numericCols = useMemo(() => {
    const set = new Set<string>();
    for (const col of columns) {
      if (rows.slice(0, 20).some((r) => typeof r[col] === "number")) set.add(col);
    }
    return set;
  }, [columns, rows]);

  const sortedRows = useMemo(() => {
    if (!sort) return rows;
    const multiplier = sort.direction === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => compareCells(a[sort.column], b[sort.column]) * multiplier);
  }, [rows, sort]);

  if (rows.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border-strong)] px-4 py-4 text-xs text-[var(--muted)]">
        No matching records were found.
      </p>
    );
  }

  const pageCount = Math.ceil(sortedRows.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(pageCount - 1, 0));
  const visibleRows = sortedRows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  function toggleSort(column: string) {
    setPage(0);
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === "asc" ? "desc" : "asc" }
        : { column, direction: "asc" },
    );
  }

  function exportCsv() {
    const csv = [
      columns.map(escapeCsvCell).join(","),
      ...sortedRows.map((row) => columns.map((column) => escapeCsvCell(row[column])).join(",")),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "order-ledger-results.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)]">
        <span className="font-medium tabular-nums">
          {rows.length.toLocaleString()} {rows.length === 1 ? "row" : "rows"}
          {truncated ? " (capped — narrow filters for full set)" : ""}
        </span>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)] transition hover:bg-[var(--surface-subtle)]"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <table className="min-w-full border-collapse text-[13px]">
          <thead className="sticky top-0 bg-[var(--surface-muted)]">
            <tr>
              {columns.map((col) => {
                const isNum = numericCols.has(col);
                const isActive = sort?.column === col;
                const Icon = !isActive ? ArrowUpDown : sort.direction === "asc" ? ArrowUp : ArrowDown;
                return (
                  <th
                    key={col}
                    scope="col"
                    className={`whitespace-nowrap border-b border-[var(--border)] px-3.5 py-2.5 text-[11.5px] font-medium text-[var(--muted)] ${
                      isNum ? "text-right" : "text-left"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col)}
                      className={`inline-flex items-center gap-1 hover:text-[var(--ink)] ${
                        isNum ? "flex-row-reverse" : ""
                      } ${isActive ? "text-[var(--ink)]" : ""}`}
                    >
                      <span>{formatColumnName(col)}</span>
                      <Icon className="h-3 w-3 opacity-60" />
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {visibleRows.map((row, i) => (
              <tr key={`${currentPage}-${i}`} className="transition-colors hover:bg-[var(--surface-muted)]">
                {columns.map((col) => {
                  const isNum = numericCols.has(col);
                  return (
                    <td
                      key={col}
                      className={`whitespace-nowrap px-3.5 py-2.5 text-[var(--ink)] ${
                        isNum ? "text-right tabular-nums" : "text-left"
                      }`}
                    >
                      {formatValue(row[col], col)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <span className="tabular-nums">
            Page {currentPage + 1} of {pageCount}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--ink)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage === pageCount - 1}
              onClick={() => setPage(currentPage + 1)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-medium text-[var(--ink)] transition hover:bg-[var(--surface-subtle)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
