import { useEffect, useRef, useState } from "react";
import { Composer } from "./components/Composer";
import { EmptyState } from "./components/EmptyState";
import { Header } from "./components/Header";
import { InfoDrawer } from "./components/InfoDrawer";
import {
  AssistantMessage,
  ErrorMessage,
  RefusalMessage,
  TypingIndicator,
  UserMessage,
} from "./components/MessageBubbles";
import { WordCloudReveal } from "./components/WordCloudReveal";
import { useConversation } from "./hooks/useConversation";
import { useTheme } from "./hooks/useTheme";
import type { DrawerTab } from "./types";

function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    messages,
    loading,
    loadingStage,
    contextTurnsCount,
    submitQuestion,
    stopRequest,
    setView,
    clearConversation,
  } = useConversation();
  const [question, setQuestion] = useState("");
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab | null>(null);
  const scrollContainerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
  }, [messages, loading]);

  function handleSubmit() {
    const value = question;
    setQuestion("");
    void submitQuestion(value);
  }

  function handleStop() {
    const restored = stopRequest();
    if (restored) setQuestion(restored);
  }

  function handleRunImmediate(text: string) {
    setQuestion("");
    void submitQuestion(text);
  }

  function handleRegenerate(text: string) {
    void submitQuestion(text, { bypassCache: true });
  }

  return (
    <div className="flex h-screen flex-col bg-[var(--canvas)] text-[var(--ink)]">
      <Header
        theme={theme}
        onToggleTheme={toggleTheme}
        activeDrawer={activeDrawer}
        onOpenDrawer={(tab) => setActiveDrawer((curr) => (curr === tab ? null : tab))}
        hasMessages={messages.length > 0}
        loading={loading}
        onClear={clearConversation}
      />

      <main
        ref={scrollContainerRef}
        id="conversation"
        aria-label="Conversation"
        className="relative flex-1 overflow-y-auto px-4 pb-8 pt-6 sm:px-6"
      >
        {messages.length === 0 && (
          <WordCloudReveal containerRef={scrollContainerRef} />
        )}
        <div className="relative z-10 flex flex-col gap-5">
          {messages.length === 0 && (
            <EmptyState
              onSelectExample={handleRunImmediate}
              onOpenSchema={() => setActiveDrawer("data")}
            />
          )}

          {messages.map((msg) => {
            if (msg.role === "user") return <UserMessage key={msg.id} message={msg} />;
            if (msg.role === "assistant-refusal") {
              return (
                <RefusalMessage
                  key={msg.id}
                  message={msg}
                  onSelectSuggestion={handleRunImmediate}
                />
              );
            }
            if (msg.role === "assistant-error") {
              return <ErrorMessage key={msg.id} message={msg} onRetry={handleRunImmediate} />;
            }
            return (
              <AssistantMessage
                key={msg.id}
                message={msg}
                onRegenerate={() => handleRegenerate(msg.question)}
                onSelectView={(nextView) => setView(msg.id, nextView)}
                onFollowUp={handleRunImmediate}
              />
            );
          })}

          {loading && <TypingIndicator stage={loadingStage} />}
        </div>
      </main>

      <Composer
        question={question}
        onChange={setQuestion}
        onSubmit={handleSubmit}
        onStop={handleStop}
        loading={loading}
        contextTurnsCount={contextTurnsCount}
        onClear={clearConversation}
      />

      <InfoDrawer
        activeTab={activeDrawer}
        onSelectTab={setActiveDrawer}
        onClose={() => setActiveDrawer(null)}
        onRunExample={handleRunImmediate}
      />
    </div>
  );
}

export default App;
