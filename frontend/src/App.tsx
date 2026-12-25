import { useCallback, useEffect, useRef, useState } from "react";
import { fetchDashboardMetrics, type DashboardMetrics, type DataProfile } from "./api";
import { AppSidebar } from "./components/AppSidebar";
import { ArchitectureModal } from "./components/ArchitectureModal";
import { Composer } from "./components/Composer";
import { DashboardPage } from "./components/DashboardPage";
import { EmptyState } from "./components/EmptyState";
import { Header, type AppPage } from "./components/Header";
import { InfoDrawer } from "./components/InfoDrawer";
import {
  AssistantMessage,
  ErrorMessage,
  RefusalMessage,
  TypingIndicator,
  UserMessage,
} from "./components/MessageBubbles";
import { useConversation } from "./hooks/useConversation";
import { useTheme } from "./hooks/useTheme";
import type { DrawerTab } from "./types";

const ARCH_MODAL_DISMISSED_KEY = "orders-arch-modal-dismissed";

function getInitialPage(): AppPage {
  if (typeof window !== "undefined" && window.location.hash === "#chat") {
    return "chat";
  }
  return "dashboard";
}

function getInitialArchOpen(): boolean {
  try {
    return window.localStorage.getItem(ARCH_MODAL_DISMISSED_KEY) !== "1";
  } catch {
    return true;
  }
}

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
  const [activePage, setActivePage] = useState<AppPage>(getInitialPage);
  const [activeDrawer, setActiveDrawer] = useState<DrawerTab | null>(null);
  const [archModalOpen, setArchModalOpen] = useState<boolean>(getInitialArchOpen);
  const [dataProfile, setDataProfile] = useState<DataProfile | null>(null);
  const [lastIngestedAt, setLastIngestedAt] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLElement>(null);

  const handleMetricsLoaded = useCallback((metrics: DashboardMetrics) => {
    setLastIngestedAt(metrics.last_ingested_at);
    if (metrics.data_profile) {
      setDataProfile(metrics.data_profile);
    } else {
      setDataProfile({
        total_line_items: 0,
        total_orders: metrics.kpi.total_orders,
        total_customers: metrics.kpi.total_customers,
        total_products: metrics.by_product?.length ?? 9,
        zero_order_customers: metrics.kpi.zero_order_customers,
        min_order_date: metrics.kpi.min_order_date,
        max_order_date: metrics.kpi.max_order_date,
        peak_day_date: null,
        peak_day_orders: 0,
        slice_peak_day_date: null,
        slice_peak_day_orders: 0,
      });
    }
  }, []);

  useEffect(() => {
    if (dataProfile || activePage !== "chat") return;
    const controller = new AbortController();
    void fetchDashboardMetrics({}, controller.signal)
      .then(handleMetricsLoaded)
      .catch(() => undefined);
    return () => controller.abort();
  }, [activePage, dataProfile, handleMetricsLoaded]);

  useEffect(() => {
    window.history.replaceState(null, "", `#${activePage}`);
  }, [activePage]);

  useEffect(() => {
    if (activePage !== "chat") return;
    const el = scrollContainerRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    });
  }, [messages, loading, activePage]);

  function handleCloseArchModal() {
    setArchModalOpen(false);
    try {
      window.localStorage.setItem(ARCH_MODAL_DISMISSED_KEY, "1");
    } catch {
      // ignore storage errors
    }
  }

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
    setActivePage("chat");
    setQuestion("");
    void submitQuestion(text);
  }

  function handleNewChat() {
    clearConversation();
    setQuestion("");
    setActivePage("chat");
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--sidebar)] text-[var(--ink)]">
      <AppSidebar
        activePage={activePage}
        onChangePage={setActivePage}
        activeDrawer={activeDrawer}
        onOpenDrawer={(tab) => setActiveDrawer((curr) => (curr === tab ? null : tab))}
        onNewChat={handleNewChat}
        dataProfile={dataProfile}
        lastIngestedAt={lastIngestedAt}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col bg-[var(--canvas)] lg:m-2 lg:ml-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-[var(--border)]">
        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          activePage={activePage}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenArchitecture={() => setArchModalOpen(true)}
          hasMessages={messages.length > 0}
          onClear={clearConversation}
        />

        {activePage === "dashboard" ? (
          <main className="flex-1 overflow-y-auto">
            <DashboardPage
              onAskQuestion={handleRunImmediate}
              onMetricsLoaded={handleMetricsLoaded}
            />
          </main>
        ) : (
          <>
            <main
              ref={scrollContainerRef}
              id="conversation"
              aria-label="Conversation"
              className="relative flex-1 overflow-y-auto px-4 pb-8 pt-6 sm:px-6"
            >
              <div className="flex flex-col gap-5">
                {messages.length === 0 && (
                  <EmptyState
                    dataProfile={dataProfile}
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
                      dataProfile={dataProfile}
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
          </>
        )}
      </div>

      <InfoDrawer
        activeTab={activeDrawer}
        dataProfile={dataProfile}
        onSelectTab={setActiveDrawer}
        onClose={() => setActiveDrawer(null)}
        onRunExample={handleRunImmediate}
      />

      <ArchitectureModal
        open={archModalOpen}
        onClose={handleCloseArchModal}
        onOpenSchema={() => setActiveDrawer("data")}
      />
    </div>
  );
}

export default App;
