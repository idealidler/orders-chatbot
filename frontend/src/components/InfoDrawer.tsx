import { useEffect } from "react";
import type { DrawerTab } from "../types";
import { DataSchemaPage } from "./DataSchemaPage";
import { CloseIcon } from "./icons";
import { MethodologyPage } from "./MethodologyPage";

export function InfoDrawer({
  activeTab,
  onSelectTab,
  onClose,
  onRunExample,
}: {
  activeTab: DrawerTab | null;
  onSelectTab: (tab: DrawerTab) => void;
  onClose: () => void;
  onRunExample: (question: string) => void;
}) {
  useEffect(() => {
    if (!activeTab) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, onClose]);

  if (!activeTab) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label="Reference panel">
      <div
        className="fixed inset-0 bg-black/25 backdrop-blur-[1px] transition-opacity dark:bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-xl">
        <div className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
          <div className="flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-0.5">
            <DrawerTabButton active={activeTab === "data"} onClick={() => onSelectTab("data")}>
              Data & schema
            </DrawerTabButton>
            <DrawerTabButton active={activeTab === "methodology"} onClick={() => onSelectTab("methodology")}>
              How it works
            </DrawerTabButton>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close reference panel"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <CloseIcon width={16} height={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-6">
          {activeTab === "data" ? (
            <DataSchemaPage
              onSelectExample={(q) => {
                onClose();
                onRunExample(q);
              }}
            />
          ) : (
            <MethodologyPage />
          )}
        </div>
      </aside>
    </div>
  );
}

function DrawerTabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-3 py-1 text-xs font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}
