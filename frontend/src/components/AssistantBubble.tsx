import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Check, Code2, Copy } from "lucide-react";
import type { DataProfile, QueryResponse } from "../api";
import { parseSqlContext } from "../utils/format";
import { formatDateShort } from "./dashboard/helpers";
import { KpiCard } from "./KpiCard";
import { ResultChart } from "./ResultChart";
import { ResultTable } from "./ResultTable";

export function AssistantBubble({
  result,
  question,
  dataProfile,
  view,
  onSelectView,
  onFollowUp,
}: {
  result: Extract<QueryResponse, { status: "ok" }>;
  question: string;
  dataProfile?: DataProfile | null;
  view: "chart" | "table";
  onSelectView: (view: "chart" | "table") => void;
  onFollowUp: (question: string) => void;
}) {
  const [showSql, setShowSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const sqlInfo = parseSqlContext(result.sql, result.rows.length);
  const hasMultipleRows = result.rows.length >= 2;
  const canChart = hasMultipleRows && (result.visualization === "chart" || result.visualization === "donut");
  const isEmpty = result.rows.length === 0;

  function copySql() {
    void navigator.clipboard?.writeText(result.sql);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 1800);
  }

  const rangeHint =
    dataProfile?.min_order_date && dataProfile?.max_order_date
      ? `${formatDateShort(dataProfile.min_order_date)} – ${formatDateShort(dataProfile.max_order_date)}`
      : "the live warehouse date range";

  return (
    <article className="space-y-3.5">
      <div className="max-w-[72ch] text-[14px] leading-relaxed text-[var(--ink)] [&_strong]:font-semibold">
        <ReactMarkdown>{result.answer}</ReactMarkdown>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {canChart && !isEmpty && (
            <div
              className="inline-flex h-8 items-center rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5"
              role="tablist"
              aria-label="Result view"
            >
              <ViewTab active={view === "chart"} onClick={() => onSelectView("chart")}>
                Chart
              </ViewTab>
              <ViewTab active={view === "table"} onClick={() => onSelectView("table")}>
                Table ({result.rows.length.toLocaleString()})
              </ViewTab>
            </div>
          )}

          {sqlInfo.statusScope && (
            <span
              className={
                sqlInfo.statusScope.tone === "accent"
                  ? "rounded-md border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-ink)]"
                  : "rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium text-[var(--muted)]"
              }
            >
              {sqlInfo.statusScope.label}
            </span>
          )}
          {result.cached && (
            <span className="rounded-md border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] text-[var(--muted)]">
              Cached
            </span>
          )}
          {result.truncated && (
            <span className="rounded-md border border-[var(--warn)]/30 bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--warn)]">
              Capped at {result.rows.length.toLocaleString()} rows
            </span>
          )}
        </div>

        {result.sql && (
          <button
            type="button"
            onClick={() => setShowSql((prev) => !prev)}
            aria-expanded={showSql}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <Code2 className="h-3.5 w-3.5" />
            <span>{showSql ? "Hide SQL" : "View SQL"}</span>
          </button>
        )}
      </div>

      {showSql && result.sql && (
        <div className="overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[#0f1115] text-[#e4e4e7]">
          <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2">
            <span className="text-[11px] font-medium text-[#a1a1aa]">Executed PostgreSQL</span>
            <button
              type="button"
              onClick={copySql}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#d4d4d8] transition hover:bg-white/10 hover:text-white"
            >
              {copiedSql ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copiedSql ? "Copied" : "Copy"}</span>
            </button>
          </div>
          <pre className="font-mono-sql max-w-full overflow-x-auto whitespace-pre-wrap p-3.5 text-xs leading-relaxed">
            {result.sql}
          </pre>
        </div>
      )}

      {isEmpty ? (
        <div className="rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--surface-muted)] px-4 py-3 text-xs text-[var(--muted)]">
          No records matched this query. Available orders span {rangeHint}.
        </div>
      ) : result.rows.length === 1 && result.visualization === "kpi" ? (
        <KpiCard rows={result.rows} />
      ) : view === "chart" && canChart ? (
        <ResultChart
          rows={result.rows}
          question={question}
          defaultMode={result.visualization === "donut" ? "donut" : undefined}
        />
      ) : (
        <ResultTable rows={result.rows} truncated={result.truncated} />
      )}

      {sqlInfo.followUps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="mr-1 text-[11px] text-[var(--muted)]">Follow up:</span>
          {sqlInfo.followUps.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onFollowUp(chip)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            >
              {chip}
            </button>
          ))}
        </div>
      )}
    </article>
  );
}

function ViewTab({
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
      className={`h-full rounded-md px-2.5 text-xs font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}
