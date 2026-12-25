import { useEffect, useRef } from "react";
import { ArrowUp, Square } from "lucide-react";

export function Composer({
  question,
  onChange,
  onSubmit,
  onStop,
  loading,
  contextTurnsCount,
  onClear,
}: {
  question: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  loading: boolean;
  contextTurnsCount: number;
  onClear: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [question]);

  const canSend = question.trim().length > 0 && !loading;

  return (
    <section
      id="ask"
      aria-label="Ask a question"
      className="shrink-0 border-t border-[var(--border)] bg-[var(--canvas)] px-4 pb-4 pt-3 sm:px-6"
    >
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (loading) onStop();
          else onSubmit();
        }}
        className="ui-card mx-auto flex max-w-3xl items-end gap-2 px-3 py-2 transition focus-within:border-[var(--border-strong)]"
      >
        <textarea
          ref={textareaRef}
          value={question}
          rows={1}
          maxLength={500}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!loading && question.trim()) formRef.current?.requestSubmit();
            }
          }}
          placeholder={
            contextTurnsCount > 0
              ? "Ask a follow-up question or slice the previous query..."
              : "Ask about revenue, orders, categories, SKUs, or accounts..."
          }
          aria-label="Question about your orders"
          className="min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-1.5 py-1 text-[13.5px] leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--muted)] focus:outline-none focus-visible:outline-none"
        />
        {loading ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--ink)] transition hover:bg-[var(--border)]"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send question"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
              canSend
                ? "bg-[var(--ink)] text-[var(--surface)] hover:opacity-90"
                : "cursor-not-allowed bg-[var(--surface-subtle)] text-[var(--muted)]"
            }`}
          >
            <ArrowUp className="h-4 w-4" />
          </button>
        )}
      </form>

      <div className="mx-auto mt-1.5 flex max-w-3xl items-center justify-between gap-2 px-1 text-[11px] text-[var(--muted)]">
        {contextTurnsCount > 0 ? (
          <span>
            Using last {contextTurnsCount} {contextTurnsCount === 1 ? "turn" : "turns"} for follow-ups.{" "}
            <button
              type="button"
              onClick={onClear}
              className="font-medium text-[var(--accent-ink)] hover:underline"
            >
              New thread
            </button>
          </span>
        ) : (
          <span>Enter to send · Shift+Enter for new line</span>
        )}
        {question.length > 380 && <span className="tabular-nums">{question.length}/500</span>}
      </div>
    </section>
  );
}
