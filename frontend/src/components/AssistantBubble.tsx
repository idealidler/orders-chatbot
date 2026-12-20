import { useState } from "react";
import ReactMarkdown from "react-markdown";
import type { QueryResponse } from "../api";
import { parseSqlContext } from "../utils/format";
import { CheckIcon, CodeIcon, CopyIcon, RefreshIcon } from "./icons";
import { KpiCard } from "./KpiCard";
import { ResultChart } from "./ResultChart";
import { ResultTable } from "./ResultTable";

export function AssistantBubble({
  result,
  view,
  onSelectView,
  onRegenerate,
  onFollowUp,
}: {
  result: Extract<QueryResponse, { status: "ok" }>;
  view: "chart" | "table";
  onSelectView: (view: "chart" | "table") => void;
  onRegenerate: () => void;
  onFollowUp: (question: string) => void;
}) {
  const [showSql, setShowSql] = useState(false);
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const sqlInfo = parseSqlContext(result.sql, result.rows.length);
  const hasMultipleRows = result.rows.length >= 2;
  const canChart = hasMultipleRows && (result.visualization === "chart" || result.visualization === "donut");
  const isEmpty = result.rows.length === 0;

  function copyText(text: string, setter: (value: boolean) => void) {
    void navigator.clipboard?.writeText(text);
    setter(true);
    window.setTimeout(() => setter(false), 1800);
  }

  return (
    <article className="space-y-3">
      {/* 1. Headline answer — always visible regardless of Chart/Table toggle */}
      <div className="max-w-[72ch] text-sm leading-relaxed text-[var(--ink)] [&_strong]:font-semibold">
        <ReactMarkdown>{result.answer}</ReactMarkdown>
      </div>

      {/* 2. Trust & scope pill strip */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
        {sqlInfo.statusScope && (
          <span
            className={
              sqlInfo.statusScope.tone === "accent"
                ? "rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[var(--accent-ink)]"
                : "rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[var(--muted)]"
            }
          >
            {sqlInfo.statusScope.label}
          </span>
        )}
        {sqlInfo.sourceTable && (
          <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[var(--muted)]">
            {sqlInfo.sourceTable}
          </span>
        )}
        {result.cached && (
          <span className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[var(--muted)]">
            Cached
          </span>
        )}
        {result.truncated && (
          <span className="rounded-full bg-[var(--warn-soft)] px-2.5 py-0.5 text-[var(--warn)]">
            Capped at {result.rows.length.toLocaleString()} rows
          </span>
        )}
      </div>

      {/* 3. Evidence zone (KPI, Chart/Donut, Table, or Empty Result guidance) */}
      {isEmpty ? (
        <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)]/50 px-4 py-3 text-xs text-[var(--muted)]">
          No records matched this query. The dataset covers orders from Feb 2023 through Sep 2026.
        </div>
      ) : result.rows.length === 1 && result.visualization === "kpi" ? (
        <KpiCard rows={result.rows} />
      ) : (
        <div className="space-y-2.5">
          {canChart && (
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5" role="tablist" aria-label="Result view">
                <ViewTab active={view === "chart"} onClick={() => onSelectView("chart")}>
                  Chart
                </ViewTab>
                <ViewTab active={view === "table"} onClick={() => onSelectView("table")}>
                  Table ({result.rows.length.toLocaleString()})
                </ViewTab>
              </div>
            </div>
          )}

          {view === "chart" && canChart ? (
            <ResultChart
              rows={result.rows}
              defaultMode={result.visualization === "donut" ? "donut" : undefined}
            />
          ) : (
            <ResultTable rows={result.rows} truncated={result.truncated} />
          )}
        </div>
      )}

      {/* 4. Action & proof bar */}
      <div className="flex flex-wrap items-center gap-1 border-t border-[var(--border)] pt-2.5">
        <ActionButton onClick={onRegenerate} label="Regenerate">
          <RefreshIcon width={14} height={14} />
        </ActionButton>
        <ActionButton
          onClick={() => copyText(result.answer, setCopiedAnswer)}
          label={copiedAnswer ? "Copied" : "Copy"}
        >
          {copiedAnswer ? <CheckIcon width={14} height={14} /> : <CopyIcon width={14} height={14} />}
        </ActionButton>

        {result.sql && (
          <button
            type="button"
            onClick={() => setShowSql((prev) => !prev)}
            aria-expanded={showSql}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium transition ${
              showSql
                ? "bg-[var(--surface-subtle)] text-[var(--ink)]"
                : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            }`}
          >
            <CodeIcon width={14} height={14} />
            <span>{showSql ? "Hide SQL" : "View SQL"}</span>
          </button>
        )}
      </div>

      {showSql && result.sql && (
        <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[#0f1419] text-[#e6edf3]">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-1.5">
            <span className="text-[11px] font-medium text-[#94a0b0]">Executed DuckDB SQL</span>
            <button
              type="button"
              onClick={() => copyText(result.sql, setCopiedSql)}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#c9d3df] transition hover:bg-white/10 hover:text-white"
            >
              {copiedSql ? <CheckIcon width={12} height={12} /> : <CopyIcon width={12} height={12} />}
              <span>{copiedSql ? "Copied" : "Copy SQL"}</span>
            </button>
          </div>
          <pre className="font-mono-sql max-w-full overflow-x-auto whitespace-pre-wrap p-3 text-xs leading-relaxed">
            {result.sql}
          </pre>
        </div>
      )}

      {/* 5. Contextual follow-up chips (zero extra LLM cost) */}
      {sqlInfo.followUps.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="mr-1 text-[11px] text-[var(--muted)]">Follow up:</span>
          {sqlInfo.followUps.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => onFollowUp(chip)}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50 hover:text-[var(--accent-ink)]"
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
      className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}

function ActionButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
    >
      {children}
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
