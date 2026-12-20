type GlyphKind = "trend" | "donut" | "bars" | "diverging";

const STARTER_GROUPS: { title: string; question: string; detail: string; glyph: GlyphKind }[] = [
  {
    title: "Revenue trend",
    question: "How has revenue trended by year?",
    detail: "Completed orders across 2023–2026",
    glyph: "trend",
  },
  {
    title: "Segment mix",
    question: "What is our revenue share by customer segment?",
    detail: "Enterprise, Mid-Market, and SMB contribution",
    glyph: "donut",
  },
  {
    title: "Top products",
    question: "Which products generate the most revenue?",
    detail: "Ranked performance across all 9 products",
    glyph: "bars",
  },
  {
    title: "Year-over-year growth",
    question: "How much did revenue grow or decline year over year?",
    detail: "Annual percentage change vs prior year",
    glyph: "diverging",
  },
];

function StarterGlyph({ kind }: { kind: GlyphKind }) {
  if (kind === "trend") {
    return (
      <svg
        width="30"
        height="16"
        viewBox="0 0 30 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0 text-[var(--muted)]/60 transition-colors duration-200 group-hover:text-[var(--chart-1)]"
      >
        <path
          d="M2 13L9 8.5L17 4L28 9.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="17" cy="4" r="2" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "donut") {
    return (
      <svg
        width="20"
        height="16"
        viewBox="0 0 20 16"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <circle
          cx="10"
          cy="8"
          r="5.5"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray="19 35"
          strokeDashoffset="0"
          className="text-[var(--muted)]/55 transition-colors duration-200 group-hover:text-[var(--chart-1)]"
        />
        <circle
          cx="10"
          cy="8"
          r="5.5"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray="9.5 35"
          strokeDashoffset="-19.8"
          className="text-[var(--muted)]/35 transition-colors duration-200 group-hover:text-[var(--chart-2)]"
        />
        <circle
          cx="10"
          cy="8"
          r="5.5"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray="4.5 35"
          strokeDashoffset="-30.1"
          className="text-[var(--muted)]/20 transition-colors duration-200 group-hover:text-[var(--chart-3)]"
        />
      </svg>
    );
  }
  if (kind === "bars") {
    return (
      <svg
        width="30"
        height="16"
        viewBox="0 0 30 16"
        aria-hidden="true"
        className="shrink-0 text-[var(--muted)]/55 transition-colors duration-200 group-hover:text-[var(--chart-1)]"
      >
        <rect x="2" y="2" width="24" height="3" rx="1" fill="currentColor" />
        <rect x="2" y="6.8" width="16" height="3" rx="1" fill="currentColor" opacity="0.82" />
        <rect x="2" y="11.6" width="10" height="3" rx="1" fill="currentColor" opacity="0.6" />
      </svg>
    );
  }
  return (
    <svg width="30" height="16" viewBox="0 0 30 16" aria-hidden="true" className="shrink-0">
      <line x1="14" y1="1.5" x2="14" y2="14.5" stroke="var(--border-strong)" strokeWidth="1" />
      <rect
        x="14.8"
        y="2"
        width="13"
        height="3"
        rx="1"
        fill="currentColor"
        className="text-[var(--muted)]/55 transition-colors duration-200 group-hover:text-[var(--chart-1)]"
      />
      <rect
        x="14.8"
        y="6.6"
        width="5"
        height="3"
        rx="1"
        fill="currentColor"
        className="text-[var(--muted)]/45 transition-colors duration-200 group-hover:text-[var(--chart-1)]"
      />
      <rect
        x="5.8"
        y="11.2"
        width="7.4"
        height="3"
        rx="1"
        fill="currentColor"
        className="text-[var(--muted)]/55 transition-colors duration-200 group-hover:text-[var(--danger)]"
      />
    </svg>
  );
}

export function EmptyState({
  onSelectExample,
  onOpenSchema,
}: {
  onSelectExample: (question: string) => void;
  onOpenSchema: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-3xl py-10 sm:py-16">
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink)] sm:text-3xl">
        Ask about orders, revenue, or customers
      </h1>
      <p className="mt-2.5 max-w-2xl text-sm leading-6 text-[var(--muted)]">
        Answers run verified, read-only SQL against 2,500 orders and 500 customers (Feb 2023 to Sep 2026). Revenue
        defaults to Completed orders unless you ask for gross or a status breakdown.
      </p>

      <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
        {STARTER_GROUPS.map((item) => (
          <button
            key={item.question}
            type="button"
            onClick={() => onSelectExample(item.question)}
            className="group flex flex-col items-start rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 text-left transition hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/35"
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--accent-ink)]">{item.title}</span>
              <StarterGlyph kind={item.glyph} />
            </div>
            <span className="mt-1 text-sm font-medium leading-snug text-[var(--ink)]">{item.question}</span>
            <span className="mt-1 text-xs text-[var(--muted)]">{item.detail}</span>
          </button>
        ))}
      </div>

      <p className="mt-5 text-xs text-[var(--muted)]">
        Want to inspect the columns or calculation rules?{" "}
        <button
          type="button"
          onClick={onOpenSchema}
          className="font-medium text-[var(--accent-ink)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
        >
          Open schema reference
        </button>
      </p>
    </div>
  );
}
