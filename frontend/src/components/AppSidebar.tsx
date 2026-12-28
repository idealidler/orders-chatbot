import { useEffect, useId, useRef, useState } from "react";
import {
  BookMarked,
  BookOpen,
  Database,
  Info,
  LayoutDashboard,
  MessageSquare,
  Plus,
  X,
} from "lucide-react";
import type { DataProfile } from "../api";
import type { DrawerTab } from "../types";
import { formatTimestamp, int } from "./dashboard/helpers";
import { BrandMarkIcon } from "./icons";
import type { AppPage } from "./Header";

export function AppSidebar({
  activePage,
  onChangePage,
  activeDrawer,
  onOpenDrawer,
  onNewChat,
  dataProfile,
  lastIngestedAt,
  mobileOpen,
  onCloseMobile,
}: {
  activePage: AppPage;
  onChangePage: (page: AppPage) => void;
  activeDrawer: DrawerTab | null;
  onOpenDrawer: (tab: DrawerTab) => void;
  onNewChat: () => void;
  dataProfile?: DataProfile | null;
  lastIngestedAt?: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const sidebarBody = (
    <div className="flex h-full w-60 flex-col bg-[var(--sidebar)] px-3 py-4 text-[var(--ink)]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-2 pb-4">
        <button
          type="button"
          onClick={() => {
            onChangePage("dashboard");
            onCloseMobile();
          }}
          className="flex items-center gap-2.5 text-left"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--ink)] text-[var(--surface)]">
            <BrandMarkIcon width={15} height={15} />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="truncate text-[13.5px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
              Order Ledger
            </div>
            <div className="truncate text-[11px] text-[var(--muted)]">Commerce Analytics</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary action CTA — mirrors shadcn dashboard-01 Quick Create */}
      <div className="px-1 pb-4">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[var(--ink)] px-3 text-[13px] font-medium text-[var(--surface)] transition hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Ask SQL query</span>
        </button>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 space-y-5 px-1" aria-label="Primary navigation">
        <div className="space-y-0.5">
          <p className="px-2.5 pb-1.5 text-[11.5px] font-medium text-[var(--muted)]">Workspace</p>
          <NavItem
            active={activePage === "dashboard"}
            icon={LayoutDashboard}
            label="Dashboard"
            onClick={() => {
              onChangePage("dashboard");
              onCloseMobile();
            }}
          />
          <NavItem
            active={activePage === "chat"}
            icon={MessageSquare}
            label="Ask the data"
            onClick={() => {
              onChangePage("chat");
              onCloseMobile();
            }}
          />
        </div>

        <div className="space-y-0.5">
          <p className="px-2.5 pb-1.5 text-[11.5px] font-medium text-[var(--muted)]">Reference</p>
          <NavItem
            active={activeDrawer === "definitions"}
            icon={BookMarked}
            label="Data definitions"
            onClick={() => {
              onOpenDrawer("definitions");
              onCloseMobile();
            }}
          />
          <NavItem
            active={activeDrawer === "data"}
            icon={Database}
            label="Data & schema"
            onClick={() => {
              onOpenDrawer("data");
              onCloseMobile();
            }}
          />
          <NavItem
            active={activeDrawer === "methodology"}
            icon={BookOpen}
            label="Methodology"
            onClick={() => {
              onOpenDrawer("methodology");
              onCloseMobile();
            }}
          />
        </div>
      </nav>

      {/* Warehouse status footer */}
      <div className="relative mt-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--positive)]" aria-hidden="true" />
            Supabase Postgres
          </span>
          <span className="text-[11px] text-[var(--muted)]">dbt marts</span>
        </div>

        {dataProfile && (
          <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-2.5 tabular-nums">
            <div>
              <dt className="text-[10.5px] text-[var(--muted)]">Orders</dt>
              <dd className="font-semibold text-[var(--ink)]">{int(dataProfile.total_orders)}</dd>
            </div>
            <div>
              <dt className="text-[10.5px] text-[var(--muted)]">Accounts</dt>
              <dd className="font-semibold text-[var(--ink)]">{int(dataProfile.total_customers)}</dd>
            </div>
          </dl>
        )}

        {lastIngestedAt && (
          <div className="mt-2 flex items-center gap-1 border-t border-[var(--border)] pt-2 text-[10.5px] text-[var(--muted)]">
            <span className="min-w-0 truncate">Last load {formatTimestamp(lastIngestedAt)}</span>
            <LastLoadInfoButton />
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop rail */}
      <aside className="hidden h-full shrink-0 border-r border-[var(--border)] lg:block">
        {sidebarBody}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full border-r border-[var(--border)] shadow-xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}

function LastLoadInfoButton() {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!pinned) return;
    function onPointerDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setPinned(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setPinned(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [pinned]);

  const show = pinned || hovered || focused;

  return (
    <div
      ref={rootRef}
      className="inline-flex shrink-0 items-center"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <button
        type="button"
        onClick={() => setPinned((v) => !v)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="How daily data loads work"
        aria-expanded={show}
        aria-describedby={show ? tooltipId : undefined}
        className="flex h-4 w-4 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)]"
      >
        <Info className="h-3 w-3" />
      </button>

      {show && (
        <div
          id={tooltipId}
          role="tooltip"
          className="absolute bottom-[calc(100%+8px)] left-0 right-0 z-50 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] p-3 text-[11.5px] leading-relaxed text-[var(--ink-secondary)] shadow-lg"
        >
          <div className="mb-1.5 border-b border-[var(--border)] pb-1 text-[11.5px] font-semibold text-[var(--ink)]">
            Daily data load
          </div>
          <p>
            A Python script (
            <code className="font-mono text-[10.5px] text-[var(--ink)]">daily_ingest.py</code>)
            generates synthetic customers, orders, and status updates, then appends them to
            Supabase Postgres (<code className="font-mono text-[10.5px] text-[var(--ink)]">raw.*</code>).
          </p>
          <p className="mt-1.5">
            A scheduled GitHub Actions workflow runs each morning (~8 AM ET), skips duplicate
            dates, and runs dbt to refresh the warehouse models.
          </p>
          <p className="mt-1.5 text-[10.5px] text-[var(--muted)]">
            Shows the latest successful run in{" "}
            <code className="font-mono text-[10px]">raw.ingestion_runs</code>.
          </p>
        </div>
      )}
    </div>
  );
}

function NavItem({
  active,
  icon: Icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition ${
        active
          ? "bg-[var(--surface)] text-[var(--ink)] shadow-[0_1px_2px_rgba(0,0,0,0.05)] ring-1 ring-[var(--border)]"
          : "text-[var(--muted)] hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
      }`}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  );
}
