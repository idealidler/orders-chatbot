import { useEffect, useState } from "react";
import {
  BarChart3,
  Database,
  GitBranch,
  Layers,
  ShieldCheck,
  Table2,
  X,
} from "lucide-react";

type FlowStage = {
  id: string;
  label: string;
  sublabel: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  detail: string;
};

const FLOW_STAGES: FlowStage[] = [
  {
    id: "actions",
    label: "GitHub Actions",
    sublabel: "Daily scheduled run",
    badge: "Trigger",
    icon: GitBranch,
    detail:
      "Runs once a day on a schedule to pull new orders, status updates, and customer signups into the warehouse automatically.",
  },
  {
    id: "raw",
    label: "Supabase raw",
    sublabel: "Incoming ledger",
    badge: "raw",
    icon: Database,
    detail:
      "Stores incoming order events exactly as received inside Postgres (append-only) so historical changes are never overwritten.",
  },
  {
    id: "stg",
    label: "dbt staging",
    sublabel: "Clean & deduplicate",
    badge: "stg",
    icon: ShieldCheck,
    detail:
      "Standardizes data types and keeps the latest status for every order, customer, and line item.",
  },
  {
    id: "core",
    label: "dbt core",
    sublabel: "Trusted business tables",
    badge: "core",
    icon: Layers,
    detail:
      "Connects orders, items, products, and customers into clean building blocks verified by automated quality tests.",
  },
  {
    id: "marts",
    label: "marts & metrics",
    sublabel: "Shared KPI rules",
    badge: "marts",
    icon: Table2,
    detail:
      "Applies one shared definition (Completed orders only count as revenue) so every chart and answer reconciles.",
  },
  {
    id: "app",
    label: "Dashboard & Chat",
    sublabel: "Live visuals & SQL Q&A",
    badge: "UI",
    icon: BarChart3,
    detail:
      "Displays interactive KPIs, trends, and tables, and lets you ask plain-English questions via safe read-only SQL.",
  },
];

export function ArchitectureModal({
  open,
  onClose,
  onOpenSchema,
}: {
  open: boolean;
  onClose: () => void;
  onOpenSchema: () => void;
}) {
  const [activeId, setActiveId] = useState<string>(FLOW_STAGES[0].id);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const activeStage = FLOW_STAGES.find((s) => s.id === activeId) ?? FLOW_STAGES[0];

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

      <div className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-6 py-5">
          <div>
            <h2
              id="arch-modal-title"
              className="text-[18px] font-semibold tracking-[-0.02em] text-[var(--ink)]"
            >
              How your order data flows
            </h2>
            <p className="mt-1 text-[13px] text-[var(--muted)]">
              From daily automated ingestion in Supabase to tested, business-ready numbers on this dashboard.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close architecture overview"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--muted)] transition hover:bg-[var(--surface-subtle)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-6 py-6">
          {/* Animated Flow Strip (horizontal on md+, vertical on mobile) */}
          <div className="flex flex-col items-stretch gap-1 md:flex-row md:items-stretch md:gap-0">
            {FLOW_STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const isActive = stage.id === activeId;
              return (
                <div key={stage.id} className="flex flex-col items-center md:flex-1 md:flex-row md:items-stretch">
                  <button
                    type="button"
                    onMouseEnter={() => setActiveId(stage.id)}
                    onFocus={() => setActiveId(stage.id)}
                    onClick={() => setActiveId(stage.id)}
                    className={`flex w-full flex-row items-center gap-3 rounded-xl border p-3 text-left transition md:h-full md:flex-col md:items-start md:justify-start md:gap-2 md:p-3 ${
                      isActive
                        ? "border-[var(--accent)]/60 bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex w-auto items-center justify-between gap-2 md:w-full">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                          isActive
                            ? "border-[var(--accent)]/30 bg-[var(--surface)] text-[var(--accent)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span className="hidden rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono-sql text-[10px] font-medium text-[var(--muted)] ring-1 ring-[var(--border)] md:inline-block">
                        {stage.badge}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-[12.5px] font-semibold text-[var(--ink)]">
                        {stage.label}
                      </div>
                      <div className="text-[11px] leading-tight text-[var(--muted)]">
                        {stage.sublabel}
                      </div>
                    </div>
                  </button>

                  {/* Animated connector */}
                  {idx < FLOW_STAGES.length - 1 && (
                    <>
                      {/* Horizontal connector (md+) */}
                      <div
                        aria-hidden="true"
                        className="relative hidden h-0.5 w-6 shrink-0 self-center overflow-hidden bg-[var(--border-strong)] md:block"
                      >
                        <span
                          className="arch-pulse-x absolute -top-[2px] left-0 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                          style={{ animationDelay: `${idx * 0.28}s` }}
                        />
                      </div>
                      {/* Vertical connector (mobile) */}
                      <div
                        aria-hidden="true"
                        className="relative h-5 w-0.5 shrink-0 overflow-hidden bg-[var(--border-strong)] md:hidden"
                      >
                        <span
                          className="arch-pulse-y absolute -left-[2px] top-0 h-1.5 w-1.5 rounded-full bg-[var(--accent)]"
                          style={{ animationDelay: `${idx * 0.28}s` }}
                        />
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Interactive plain-English commentary */}
          <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3.5">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-[var(--ink)]">{activeStage.label}</span>
              <span className="rounded border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 font-mono-sql text-[10px] text-[var(--muted)]">
                {activeStage.badge}
              </span>
            </div>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--ink-secondary)]">
              {activeStage.detail}
            </p>
          </div>

          <p className="mt-4 text-[12px] leading-relaxed text-[var(--muted)]">
            Hover or click any stage above to see what it does. Everything shown in the charts and SQL chat is tested automatically in dbt before reaching this screen, so Completed revenue, returns, and order counts always reconcile.
          </p>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-muted)] px-6 py-3.5">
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
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg bg-[var(--ink)] px-4 text-[13px] font-medium text-[var(--surface)] transition hover:opacity-90"
          >
            Explore dashboard
          </button>
        </div>
      </div>
    </div>
  );
}
