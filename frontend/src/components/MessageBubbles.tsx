import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { DataProfile } from "../api";
import type { ChatMessage } from "../types";
import { timeLabel } from "../utils/format";
import { AssistantBubble } from "./AssistantBubble";

const REFUSAL_SUGGESTIONS = [
  "Show revenue by product category.",
  "Which category has the highest average order value?",
  "How many orders are completed vs returned?",
];

export function UserMessage({ message }: { message: Extract<ChatMessage, { role: "user" }> }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl justify-end">
      <div className="max-w-[82%]">
        <div className="rounded-xl rounded-br-sm bg-[var(--ink)] px-4 py-2.5 text-[13.5px] leading-relaxed text-[var(--surface)]">
          {message.text}
        </div>
        <div className="mt-1 text-right text-[11px] tabular-nums text-[var(--muted)]">
          {timeLabel(message.timestamp)}
        </div>
      </div>
    </div>
  );
}

export function AssistantMessage({
  message,
  dataProfile,
  onSelectView,
  onFollowUp,
}: {
  message: Extract<ChatMessage, { role: "assistant" }>;
  dataProfile?: DataProfile | null;
  onSelectView: (view: "chart" | "table") => void;
  onFollowUp: (question: string) => void;
}) {
  const isWide =
    message.result.rows.length > 1 &&
    (message.view === "table" ||
      message.result.visualization === "chart" ||
      message.result.visualization === "donut");

  return (
    <div className={`mx-auto w-full ${isWide ? "max-w-5xl" : "max-w-3xl"} transition-[max-width] duration-200`}>
      <div className="ui-card px-5 py-4 sm:px-6">
        <AssistantBubble
          result={message.result}
          question={message.question}
          dataProfile={dataProfile}
          view={message.view}
          onSelectView={onSelectView}
          onFollowUp={onFollowUp}
        />
      </div>
    </div>
  );
}

export function RefusalMessage({
  message,
  onSelectSuggestion,
}: {
  message: Extract<ChatMessage, { role: "assistant-refusal" }>;
  onSelectSuggestion: (question: string) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl">
      <div className="ui-card px-5 py-4">
        <p className="text-xs font-medium text-[var(--muted)]">Outside available dataset</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[var(--ink)]">
          {message.reason || "This dataset does not include the fields needed to answer that question."}
        </p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {REFUSAL_SUGGESTIONS.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onSelectSuggestion(suggestion)}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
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
        className={`flex flex-col gap-3 rounded-xl border px-5 py-4 text-[13.5px] sm:flex-row sm:items-center sm:justify-between ${
          isRateLimit
            ? "border-[var(--warn)]/35 bg-[var(--warn-soft)] text-[var(--warn)]"
            : "border-[var(--danger)]/35 bg-[var(--danger-soft)] text-[var(--danger)]"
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
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-current/25 bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      </div>
    </div>
  );
}

const STAGE_LABELS = [
  "Generating SQL query...",
  "Running against Supabase Postgres...",
  "Still waiting. The backend may be waking up...",
];

export function TypingIndicator({ stage }: { stage: number }) {
  const label = STAGE_LABELS[Math.min(stage, STAGE_LABELS.length - 1)];
  return (
    <div className="mx-auto w-full max-w-3xl" role="status" aria-live="polite">
      <div className="ui-card inline-flex items-center gap-2.5 px-4 py-2.5 text-xs font-medium text-[var(--muted)]">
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
