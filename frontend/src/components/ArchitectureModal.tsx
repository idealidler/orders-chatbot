import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, GitBranch, Pause, Play, RotateCcw, X } from "lucide-react";
import { DetailPanel } from "./architecture/DetailPanel";
import { DiagramStage } from "./architecture/DiagramStage";
import {
  HorizontalConnector,
  RowTurnConnector,
  VerticalConnector,
} from "./architecture/FlowConnector";
import { FLOW_BY_TAB, type FlowTab } from "./architecture/flowData";

const WALKTHROUGH_MS = 2600;

export function ArchitectureModal({
  open,
  defaultTab = "dashboard",
  onClose,
  onOpenSchema,
}: {
  open: boolean;
  defaultTab?: FlowTab;
  onClose: () => void;
  onOpenSchema: () => void;
}) {
  const [showSpecs, setShowSpecs] = useState(false);

  if (!open) return null;

  return (
    <ArchitectureDialog
      key={defaultTab}
      defaultTab={defaultTab}
      onClose={onClose}
      onOpenSchema={onOpenSchema}
      showSpecs={showSpecs}
      onToggleSpecs={() => setShowSpecs((prev) => !prev)}
    />
  );
}

function ArchitectureDialog({
  defaultTab,
  onClose,
  onOpenSchema,
  showSpecs,
  onToggleSpecs,
}: {
  defaultTab: FlowTab;
  onClose: () => void;
  onOpenSchema: () => void;
  showSpecs: boolean;
  onToggleSpecs: () => void;
}) {
  const [activeTab, setActiveTab] = useState<FlowTab>(defaultTab);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const stageRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const tabRefs = useRef<Partial<Record<FlowTab, HTMLButtonElement | null>>>({});

  const flow = FLOW_BY_TAB[activeTab];
  const activeStage = flow.stages[activeIndex] ?? flow.stages[0];

  // Manage focus entry/restore and body scroll lock for the mounted dialog.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      opener?.focus();
    };
  }, []);

  // Escape & focus trap inside the modal dialog.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const container = dialogRef.current;
      if (!container) return;
      const focusables = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null);
      if (focusables.length === 0) return;

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!current || current === first || !container.contains(current)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!current || current === last || !container.contains(current)) {
        e.preventDefault();
        first.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // Gentle optional step-by-step walkthrough (stops at step 06).
  useEffect(() => {
    if (!isPlaying) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (prev >= flow.stages.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, WALKTHROUGH_MS);
    return () => window.clearInterval(id);
  }, [isPlaying, flow.stages.length]);

  const selectTab = useCallback((next: FlowTab) => {
    setActiveTab(next);
    setActiveIndex(0);
    setIsPlaying(false);
  }, []);

  function handleTabKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, current: FlowTab) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: FlowTab = current === "dashboard" ? "chatbot" : "dashboard";
    selectTab(next);
    tabRefs.current[next]?.focus();
  }

  function handleStageKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      nextIdx = (idx + 1) % flow.stages.length;
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      nextIdx = (idx - 1 + flow.stages.length) % flow.stages.length;
    }
    if (nextIdx === null) return;
    e.preventDefault();
    setIsPlaying(false);
    setActiveIndex(nextIdx);
    stageRefs.current[nextIdx]?.focus();
  }

  function handleWalkthroughToggle() {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (activeIndex >= flow.stages.length - 1) {
      setActiveIndex(0);
    }
    setIsPlaying(true);
  }

  const isAtEnd = activeIndex >= flow.stages.length - 1 && !isPlaying;
  const rowOne = flow.stages.slice(0, 3);
  const rowTwo = flow.stages.slice(3, 6);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="arch-modal-title"
    >
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={dialogRef}
        className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
      >
        {/* Sticky header with segmented tab control */}
        <div className="shrink-0 border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                id="arch-modal-title"
                className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--ink)]"
              >
                How Order Ledger works
              </h2>
              <p className="mt-0.5 text-[13px] text-[var(--muted)]">{flow.subtitle}</p>
            </div>
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              aria-label="Close architecture overview"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div
              role="tablist"
              aria-label="Architecture flows"
              className="inline-flex h-8 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs"
            >
              {(["dashboard", "chatbot"] as const).map((tabId) => {
                const isSelected = activeTab === tabId;
                return (
                  <button
                    key={tabId}
                    ref={(el) => {
                      tabRefs.current[tabId] = el;
                    }}
                    id={`arch-tab-${tabId}`}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    aria-controls={`arch-panel-${tabId}`}
                    tabIndex={isSelected ? 0 : -1}
                    onClick={() => selectTab(tabId)}
                    onKeyDown={(e) => handleTabKeyDown(e, tabId)}
                    className={`h-full whitespace-nowrap rounded-md px-3 font-medium transition ${
                      isSelected
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                        : "text-[var(--muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {FLOW_BY_TAB[tabId].tabLabel}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleWalkthroughToggle}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[var(--accent-ink)]" />
                  <span>Pause</span>
                </>
              ) : isAtEnd ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Replay flow</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>Walk through</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div
          id={`arch-panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`arch-tab-${activeTab}`}
          className="flex-1 overflow-y-auto px-5 py-5 sm:px-6"
        >
          <div key={activeTab} className="arch-tab-in space-y-4">
            {/* Diagram frame */}
            <div
              className="rounded-xl border border-[var(--border)] bg-[var(--canvas)] p-4"
              style={{
                backgroundImage:
                  "radial-gradient(color-mix(in srgb, var(--border-strong) 55%, transparent) 1px, transparent 1px)",
                backgroundSize: "16px 16px",
              }}
            >
              {/* Desktop 2-row left-to-right diagram */}
              <div className="hidden md:block">
                <div className="grid grid-cols-[1fr_28px_1fr_28px_1fr] items-stretch">
                  {rowOne.map((stage, i) => (
                    <div key={stage.id} className="contents">
                      <DiagramStage
                        stage={stage}
                        isActive={activeIndex === i}
                        isPassed={i < activeIndex}
                        onSelect={() => {
                          setIsPlaying(false);
                          setActiveIndex(i);
                        }}
                        buttonRef={(el) => {
                          stageRefs.current[i] = el;
                        }}
                        onKeyDown={(e) => handleStageKeyDown(e, i)}
                      />
                      {i < 2 && (
                        <HorizontalConnector
                          active={activeIndex === i + 1}
                          passed={activeIndex > i}
                          delay={i * 0.25}
                        />
                      )}
                    </div>
                  ))}
                </div>

                <RowTurnConnector passed={activeIndex >= 3} />

                <div className="grid grid-cols-[1fr_28px_1fr_28px_1fr] items-stretch">
                  {rowTwo.map((stage, i) => {
                    const idx = i + 3;
                    return (
                      <div key={stage.id} className="contents">
                        <DiagramStage
                          stage={stage}
                          isActive={activeIndex === idx}
                          isPassed={idx < activeIndex}
                          onSelect={() => {
                            setIsPlaying(false);
                            setActiveIndex(idx);
                          }}
                          buttonRef={(el) => {
                            stageRefs.current[idx] = el;
                          }}
                          onKeyDown={(e) => handleStageKeyDown(e, idx)}
                        />
                        {i < 2 && (
                          <HorizontalConnector
                            active={activeIndex === idx + 1}
                            passed={activeIndex > idx}
                            delay={idx * 0.25}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mobile vertical stack */}
              <div className="flex flex-col md:hidden">
                {flow.stages.map((stage, i) => (
                  <div key={stage.id}>
                    <DiagramStage
                      stage={stage}
                      isActive={activeIndex === i}
                      isPassed={i < activeIndex}
                      onSelect={() => {
                        setIsPlaying(false);
                        setActiveIndex(i);
                      }}
                      buttonRef={(el) => {
                        stageRefs.current[i] = el;
                      }}
                      onKeyDown={(e) => handleStageKeyDown(e, i)}
                    />
                    {i < flow.stages.length - 1 && (
                      <VerticalConnector passed={activeIndex > i} delay={i * 0.2} />
                    )}
                  </div>
                ))}
              </div>

              {/* Subtle branch callout row */}
              {activeTab === "dashboard" ? (
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3 text-[11.5px] text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)]">
                    <GitBranch className="h-3.5 w-3.5 text-[var(--muted)]" />
                    After core:
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[var(--ink-secondary)]">
                    Dashboard
                    <ArrowRight className="h-3 w-3 text-[var(--muted)]" />
                    <code className="font-mono-sql text-[11px] text-[var(--ink)]">core</code>
                    tables (53 YAML tests)
                  </span>
                  <button
                    type="button"
                    onClick={() => selectTab("chatbot")}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[var(--accent-ink)] transition hover:border-[var(--accent)]/50 hover:bg-[var(--accent-soft)]"
                  >
                    <span>Chatbot</span>
                    <ArrowRight className="h-3 w-3" />
                    <code className="font-mono-sql text-[11px]">marts</code>
                    <span>tables (53 YAML tests)</span>
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border)] pt-3 text-[11.5px] text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--warn)]"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[var(--ink-secondary)]">Step 03 refusal:</span>
                    <span>
                      <code className="font-mono-sql text-[11px] text-[var(--ink)]">
                        CANNOT_ANSWER
                      </code>{" "}
                      for missing fields (cost, margin, supplier)
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--positive)]"
                      aria-hidden="true"
                    />
                    <span className="font-medium text-[var(--ink-secondary)]">Step 05 recovery:</span>
                    <span>1× automatic retry on Postgres SQL error</span>
                  </span>
                </div>
              )}
            </div>

            {/* Active step detail & synchronized example trace */}
            <DetailPanel
              stage={activeStage}
              traceTitle={flow.traceTitle}
              showSpecs={showSpecs}
              onToggleSpecs={onToggleSpecs}
            />
          </div>
        </div>

        {/* Sticky footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)] px-5 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSchema();
              }}
              className="text-xs font-medium text-[var(--accent-ink)] hover:underline"
            >
              Inspect column schema
            </button>
            <span className="hidden text-[11.5px] text-[var(--muted)] sm:inline">
              dbt tests run after each build; chat SQL is checked by{" "}
              <code className="font-mono-sql text-[11px]">sqlglot</code> at runtime.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg bg-[var(--ink)] px-4 text-[13px] font-medium text-[var(--surface)] transition hover:opacity-90"
          >
            {defaultTab === "chatbot" ? "Done" : "Explore dashboard"}
          </button>
        </div>
      </div>
    </div>
  );
}
