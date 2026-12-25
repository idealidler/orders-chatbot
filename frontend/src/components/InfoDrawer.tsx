import { useEffect } from "react";
import { X } from "lucide-react";
import type { DataProfile } from "../api";
import type { DrawerTab } from "../types";
import { DataDefinitionsPage } from "./DataDefinitionsPage";
import { DataSchemaPage } from "./DataSchemaPage";
import { MethodologyPage } from "./MethodologyPage";

export function InfoDrawer({
  activeTab,
  dataProfile,
  onSelectTab,
  onClose,
  onRunExample,
}: {
  activeTab: DrawerTab | null;
  dataProfile?: DataProfile | null;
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
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Reference panel">
      <div
        className="fixed inset-0 bg-black/35 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-5">
          <div className="inline-flex h-8 max-w-full items-center overflow-x-auto rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs">
            <DrawerTabButton active={activeTab === "definitions"} onClick={() => onSelectTab("definitions")}>
              Definitions
            </DrawerTabButton>
            <DrawerTabButton active={activeTab === "data"} onClick={() => onSelectTab("data")}>
              Data & schema
            </DrawerTabButton>
            <DrawerTabButton active={activeTab === "methodology"} onClick={() => onSelectTab("methodology")}>
              Methodology
            </DrawerTabButton>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-6 sm:px-6">
          {activeTab === "definitions" ? (
            <DataDefinitionsPage />
          ) : activeTab === "data" ? (
            <DataSchemaPage
              dataProfile={dataProfile}
              onSelectExample={(q) => {
                onClose();
                onRunExample(q);
              }}
            />
          ) : (
            <MethodologyPage dataProfile={dataProfile} />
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
      className={`h-full shrink-0 whitespace-nowrap rounded-md px-3 font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
          : "text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}
