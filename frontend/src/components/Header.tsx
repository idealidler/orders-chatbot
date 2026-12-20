import { useEffect, useRef, useState } from "react";
import { BrandMarkIcon, MoonIcon, SunIcon, TrashIcon } from "./icons";
import type { DrawerTab } from "../types";

export function Header({
  theme,
  onToggleTheme,
  activeDrawer,
  onOpenDrawer,
  hasMessages,
  loading = false,
  onClear,
}: {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  activeDrawer: DrawerTab | null;
  onOpenDrawer: (tab: DrawerTab) => void;
  hasMessages: boolean;
  loading?: boolean;
  onClear: () => void;
}) {
  const prevLoading = useRef(loading);
  const [settled, setSettled] = useState(false);

  useEffect(() => {
    const wasLoading = prevLoading.current;
    prevLoading.current = loading;
    if (wasLoading && !loading) {
      setSettled(true);
      const timer = window.setTimeout(() => setSettled(false), 540);
      return () => window.clearTimeout(timer);
    }
  }, [loading]);

  const markState = loading ? "loading" : settled ? "settled" : "idle";

  return (
    <header className="sticky top-0 z-20 flex h-13 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur sm:px-6">
      <div
        className="bm-lockup flex min-w-0 cursor-default select-none items-center gap-2.5"
        data-state={markState}
        title={loading ? "Running query…" : "Order Intelligence"}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#0d9488] to-[#4f46e5] text-white shadow-xs">
          <BrandMarkIcon width={15} height={15} />
        </span>
        <span className="truncate text-sm font-semibold tracking-tight text-[var(--ink)]">
          Order Intelligence
        </span>
      </div>

      <nav aria-label="Workspace actions" className="flex shrink-0 items-center gap-1">
        <HeaderButton
          active={activeDrawer === "data"}
          onClick={() => onOpenDrawer("data")}
        >
          Schema
        </HeaderButton>
        <HeaderButton
          active={activeDrawer === "methodology"}
          onClick={() => onOpenDrawer("methodology")}
        >
          How it works
        </HeaderButton>
        {hasMessages && (
          <button
            type="button"
            onClick={onClear}
            className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            aria-label="Clear thread"
            title="Clear thread"
          >
            <TrashIcon width={14} height={14} />
            <span className="hidden sm:inline">Clear</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <SunIcon width={15} height={15} /> : <MoonIcon width={15} height={15} />}
        </button>
      </nav>
    </header>
  );
}

function HeaderButton({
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
      className={`h-8 rounded-md px-2.5 text-xs font-medium transition ${
        active
          ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
          : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}
