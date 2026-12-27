import { ChevronDown, ChevronRight } from "lucide-react";
import type { FlowStageData } from "./flowData";

export function DetailPanel({
  stage,
  traceTitle,
  showSpecs,
  onToggleSpecs,
}: {
  stage: FlowStageData;
  traceTitle: string;
  showSpecs: boolean;
  onToggleSpecs: () => void;
}) {
  return (
    <div key={stage.id} className="arch-panel-in space-y-2.5">
      {/* Synchronized concrete example trace */}
      <div className="flex flex-col gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-2.5">
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11.5px] font-medium text-[var(--muted)]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
          Step {stage.step} trace ({traceTitle})
        </span>
        <span
          aria-hidden="true"
          className="hidden h-3 w-px shrink-0 bg-[var(--border)] sm:inline-block"
        />
        <span className="min-w-0 break-words font-mono-sql text-[11.5px] leading-relaxed text-[var(--ink)]">
          {stage.trace}
        </span>
      </div>

      {/* Plain-English explanation + progressive disclosure specs */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-sql text-[11px] font-medium tabular-nums text-[var(--accent-ink)]">
              {stage.step}
            </span>
            <h3 className="text-[13.5px] font-semibold text-[var(--ink)]">{stage.label}</h3>
            <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono-sql text-[10px] font-medium text-[var(--muted)] ring-1 ring-[var(--border)]">
              {stage.badge}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleSpecs}
            aria-expanded={showSpecs}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--muted)] transition hover:bg-[var(--surface)] hover:text-[var(--ink)]"
          >
            {showSpecs ? (
              <ChevronDown className="h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" />
            )}
            <span>Under the hood</span>
          </button>
        </div>

        <p className="mt-1.5 max-w-[74ch] text-[13px] leading-relaxed text-[var(--ink-secondary)]">
          {stage.summary}
        </p>

        {showSpecs && (
          <div className="mt-3 border-t border-[var(--border)] pt-3">
            <div className="flex flex-wrap gap-1.5">
              {stage.specs.map((spec) => (
                <span
                  key={spec}
                  className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono-sql text-[11px] text-[var(--ink-secondary)]"
                >
                  {spec}
                </span>
              ))}
            </div>
            <p className="mt-2 max-w-[74ch] text-[12px] leading-relaxed text-[var(--muted)]">
              {stage.techNote}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
