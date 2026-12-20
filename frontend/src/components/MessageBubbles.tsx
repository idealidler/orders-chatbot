import { useEffect, useState } from "react";
import type { ChatMessage } from "../types";
import { timeLabel } from "../utils/format";
import { AssistantBubble } from "./AssistantBubble";
import { RefreshIcon } from "./icons";

const REFUSAL_SUGGESTIONS = [
  "Show revenue by product category.",
  "Which category has the highest average order value?",
  "How many orders are completed vs returned?",
];

export function UserMessage({ message }: { message: Extract<ChatMessage, { role: "user" }> }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl justify-end">
      <div className="max-w-[85%]">
        <div className="rounded-2xl rounded-br-sm bg-[var(--ink)] px-4 py-2.5 text-sm leading-relaxed text-[var(--surface)] shadow-xs">
          {message.text}
        </div>
        <div className="mt-1 pr-1 text-right text-[11px] text-[var(--muted)]">
          {timeLabel(message.timestamp)}
        </div>
      </div>
    </div>
  );
}

export function AssistantMessage({
  message,
  onRegenerate,
  onSelectView,
  onFollowUp,
}: {
  message: Extract<ChatMessage, { role: "assistant" }>;
  onRegenerate: () => void;
  onSelectView: (view: "chart" | "table") => void;
  onFollowUp: (question: string) => void;
}) {
  const isWide =
    message.result.rows.length > 1 &&
    (message.view === "table" || message.result.visualization === "chart" || message.result.visualization === "donut");

  return (
    <div className={`mx-auto w-full ${isWide ? "max-w-5xl" : "max-w-3xl"} transition-[max-width] duration-200`}>
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4 shadow-xs sm:px-6 sm:py-5">
        <AssistantBubble
          result={message.result}
          view={message.view}
          onSelectView={onSelectView}
          onRegenerate={onRegenerate}
          onFollowUp={onFollowUp}
        />
      </div>
    </div>
  );
}

/** Calm neutral card for out-of-scope questions — never styled like a crash. */
export function RefusalMessage({
  message,
  onSelectSuggestion,
}: {
  message: Extract<ChatMessage, { role: "assistant-refusal" }>;
  onSelectSuggestion: (question: string) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-4">
        <p className="text-xs font-semibold text-[var(--muted)]">Outside available data</p>
        <p className="mt-1 text-sm leading-relaxed text-[var(--ink)]">
          {message.reason || "This dataset doesn't include the fields needed to answer that question."}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {REFUSAL_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSelectSuggestion(suggestion)}
              className="rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent-ink)]"
            >
              {suggestion}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ErrorMessage({
  message,
  onRetry,
}: {
  message: Extract<ChatMessage, { role: "assistant-error" }>;
  onRetry: (question: string) => void;
}) {
  const [remaining, setRemaining] = useState(message.retryAfterSeconds ?? 0);

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);

  const isRateLimit = Boolean(message.retryAfterSeconds);

  return (
    <div className="mx-auto w-full max-w-3xl">
      <div
        className={`flex flex-col gap-3 rounded-xl border px-5 py-4 text-sm sm:flex-row sm:items-center sm:justify-between ${
          isRateLimit
            ? "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--warn)]"
            : "border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]"
        }`}
      >
        <p className="leading-snug">
          {message.text}
          {remaining > 0 && ` (retry in ${remaining}s)`}
        </p>
        <button
          type="button"
          disabled={remaining > 0}
          onClick={() => onRetry(message.retryQuestion)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md border border-current/25 bg-[var(--surface)]/80 px-3 py-1.5 text-xs font-semibold transition hover:bg-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshIcon width={13} height={13} />
          Retry
        </button>
      </div>
    </div>
  );
}

const STAGE_LABELS = [
  "Writing SQL…",
  "Running query and checking results…",
  "Still working — first request may wake the analytics service…",
];

export function TypingIndicator({ stage }: { stage: number }) {
  const label = STAGE_LABELS[Math.min(stage, STAGE_LABELS.length - 1)];
  return (
    <div className="mx-auto w-full max-w-3xl" role="status" aria-live="polite">
      <div className="inline-flex items-center gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-xs font-medium text-[var(--muted)] shadow-xs">
        <span className="flex gap-1" aria-hidden="true">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)]" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)] [animation-delay:150ms]" />
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--accent)] [animation-delay:300ms]" />
        </span>
        <span>{label}</span>
      </div>
    </div>
  );
}
