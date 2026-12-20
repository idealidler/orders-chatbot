import { useRef, useState } from "react";
import { askQuestion, QueryError, type HistoryTurn } from "../api";
import type { ChatMessage } from "../types";

const MAX_HISTORY_TURNS = 4;

let nextMessageId = 0;
function createMessageId(): string {
  nextMessageId += 1;
  return `msg-${Date.now()}-${nextMessageId}`;
}

export function useConversation() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState(0);
  const stageTimers = useRef<number[]>([]);
  const activeController = useRef<AbortController | null>(null);
  const lastSubmittedQuestion = useRef<string>("");

  function clearStageTimers() {
    for (const timer of stageTimers.current) {
      window.clearTimeout(timer);
    }
    stageTimers.current = [];
  }

  const contextTurnsCount = Math.min(
    MAX_HISTORY_TURNS,
    messages.filter((msg) => msg.role === "assistant" && Boolean(msg.result.sql)).length,
  );

  async function submitQuestion(rawQuestion: string, options?: { bypassCache?: boolean }) {
    const trimmed = rawQuestion.trim();
    if (!trimmed || loading) return;

    const controller = new AbortController();
    activeController.current = controller;
    lastSubmittedQuestion.current = trimmed;

    const history: HistoryTurn[] = messages
      .filter((msg): msg is Extract<ChatMessage, { role: "assistant" }> => msg.role === "assistant" && Boolean(msg.result.sql))
      .slice(-MAX_HISTORY_TURNS)
      .map((msg) => ({ question: msg.question, sql: msg.result.sql }));

    setMessages((prev) => [...prev, { id: createMessageId(), role: "user", text: trimmed, timestamp: Date.now() }]);
    setLoading(true);
    setLoadingStage(0);
    clearStageTimers();
    stageTimers.current = [
      window.setTimeout(() => setLoadingStage(1), 1800),
      window.setTimeout(() => setLoadingStage(2), 5000),
    ];

    try {
      const result = await askQuestion(trimmed, {
        history,
        bypassCache: options?.bypassCache,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      if (result.status === "cannot_answer") {
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: "assistant-refusal",
            reason: result.reason,
            question: trimmed,
            timestamp: Date.now(),
          },
        ]);
      } else {
        const defaultView: "chart" | "table" =
          result.visualization === "table" ? "table" : "chart";
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId(),
            role: "assistant",
            result,
            view: defaultView,
            question: trimmed,
            timestamp: Date.now(),
          },
        ]);
      }
    } catch (err) {
      if (controller.signal.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      const text =
        err instanceof QueryError
          ? err.message
          : "Unexpected error while running your question. Please try again.";
      const retryAfterSeconds = err instanceof QueryError ? err.retryAfterSeconds : undefined;
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: "assistant-error",
          text,
          retryQuestion: trimmed,
          retryAfterSeconds,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      if (activeController.current === controller) {
        activeController.current = null;
        clearStageTimers();
        setLoadingStage(0);
        setLoading(false);
      }
    }
  }

  /** Abort the active request and return its question text so the composer can restore it. */
  function stopRequest(): string {
    const question = lastSubmittedQuestion.current;
    activeController.current?.abort();
    activeController.current = null;
    clearStageTimers();
    setLoadingStage(0);
    setLoading(false);
    return question;
  }

  function setView(id: string, view: "chart" | "table") {
    setMessages((prev) =>
      prev.map((item) => (item.id === id && item.role === "assistant" ? { ...item, view } : item)),
    );
  }

  function clearConversation() {
    activeController.current?.abort();
    activeController.current = null;
    clearStageTimers();
    setLoadingStage(0);
    setLoading(false);
    setMessages([]);
  }

  return {
    messages,
    loading,
    loadingStage,
    contextTurnsCount,
    submitQuestion,
    stopRequest,
    setView,
    clearConversation,
  };
}
