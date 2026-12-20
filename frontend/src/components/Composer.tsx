import { useEffect, useRef } from "react";
import { SendIcon, StopIcon } from "./icons";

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
      className="shrink-0 border-t border-[var(--border)] bg-[var(--canvas)]/95 px-4 pb-3.5 pt-3 backdrop-blur sm:px-6"
    >
      <form
        ref={formRef}
        onSubmit={(e) => {
          e.preventDefault();
          if (loading) {
            onStop();
          } else {
            onSubmit();
          }
        }}
        className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 shadow-xs transition focus-within:border-[var(--accent)]"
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
              if (!loading && question.trim()) {
                formRef.current?.requestSubmit();
              }
            }
          }}
          placeholder={
            contextTurnsCount > 0
              ? "Ask a follow-up or start a new question…"
              : "Ask about revenue, orders, categories, or customers…"
          }
          aria-label="Question about your orders"
          className="min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-1.5 py-1.5 text-sm leading-6 text-[var(--ink)] outline-none placeholder:text-[var(--muted)]/80"
        />
        {loading ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="Stop generating"
            title="Stop generating"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--ink)] transition hover:bg-[var(--border)]"
          >
            <StopIcon width={14} height={14} />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Send question"
            title="Send question"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition ${
              canSend
                ? "bg-[var(--accent)] text-[var(--accent-on)] hover:bg-[var(--accent-hover)]"
                : "cursor-not-allowed bg-[var(--surface-subtle)] text-[var(--muted)]"
            }`}
          >
            <SendIcon width={15} height={15} />
          </button>
        )}
      </form>

      <div className="mx-auto mt-1.5 flex max-w-3xl items-center justify-between gap-2 px-1 text-[11px] text-[var(--muted)]">
        {contextTurnsCount > 0 ? (
          <span>
            Using last {contextTurnsCount} {contextTurnsCount === 1 ? "turn" : "turns"} for follow-ups{" "}
            <button
              type="button"
              onClick={onClear}
              className="ml-1 font-medium text-[var(--accent-ink)] hover:underline"
            >
              New thread
            </button>
          </span>
        ) : (
          <span>Enter to send, Shift+Enter for a new line</span>
        )}
        {question.length > 380 && (
          <span className="tabular-nums">{question.length}/500</span>
        )}
      </div>
    </section>
  );
}
