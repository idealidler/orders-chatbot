import { Menu, Moon, Sun, Trash2, Workflow } from "lucide-react";

export type AppPage = "dashboard" | "chat";

export function Header({
  theme,
  onToggleTheme,
  activePage,
  onOpenMobileMenu,
  onOpenArchitecture,
  hasMessages,
  onClear,
}: {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  activePage: AppPage;
  onOpenMobileMenu: () => void;
  onOpenArchitecture: () => void;
  hasMessages: boolean;
  onClear: () => void;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink)] transition hover:bg-[var(--surface-subtle)] lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <h1 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
          {activePage === "dashboard" ? "Order Dashboard" : "Ask the data"}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={onOpenArchitecture}
          aria-label="View data pipeline architecture"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          title="View data pipeline architecture"
        >
          <Workflow className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Architecture</span>
        </button>

        {activePage === "chat" && hasMessages && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
            aria-label="Clear conversation"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={theme === "dark" ? "Light mode" : "Dark mode"}
        >
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </div>
    </header>
  );
}
