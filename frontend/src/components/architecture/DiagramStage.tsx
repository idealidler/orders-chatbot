import type { FlowStageData } from "./flowData";

export function DiagramStage({
  stage,
  isActive,
  isPassed,
  onSelect,
  buttonRef,
  onKeyDown,
}: {
  stage: FlowStageData;
  isActive: boolean;
  isPassed: boolean;
  onSelect: () => void;
  buttonRef: (el: HTMLButtonElement | null) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLButtonElement>) => void;
}) {
  const Icon = stage.icon;

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-pressed={isActive}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={`group flex h-full w-full flex-col justify-between rounded-xl border p-3.5 text-left transition duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
        isActive
          ? "border-[var(--accent)] bg-[var(--accent-soft)] shadow-xs"
          : isPassed
            ? "border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--accent)]/60"
            : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]"
      }`}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
              isActive
                ? "border-[var(--accent)]/30 bg-[var(--surface)] text-[var(--accent-ink)]"
                : isPassed
                  ? "border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--ink)]"
                  : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--ink-secondary)] group-hover:text-[var(--ink)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
          </span>
          <span
            className={`font-mono-sql text-[11px] font-medium tabular-nums ${
              isActive ? "text-[var(--accent-ink)]" : "text-[var(--muted)]"
            }`}
          >
            {stage.step}
          </span>
        </div>

        <span
          className={`shrink-0 rounded px-1.5 py-0.5 font-mono-sql text-[10px] font-medium ring-1 ${
            isActive
              ? "bg-[var(--surface)] text-[var(--accent-ink)] ring-[var(--accent)]/25"
              : "bg-[var(--surface-muted)] text-[var(--muted)] ring-[var(--border)]"
          }`}
        >
          {stage.badge}
        </span>
      </div>

      <div className="mt-3 min-w-0">
        <div className="text-[13px] font-semibold leading-snug text-[var(--ink)]">
          {stage.label}
        </div>
        <div className="mt-0.5 text-[11.5px] leading-snug text-[var(--muted)]">
          {stage.sublabel}
        </div>
      </div>
    </button>
  );
}
