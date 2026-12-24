function Step({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[11px] font-semibold tabular-nums text-[var(--accent-ink)]">
        {number}
      </span>
      <div>
        <p className="text-sm font-semibold text-[var(--ink)]">{title}</p>
        <div className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{children}</div>
      </div>
    </div>
  );
}

const STACK = ["dbt-postgres", "Supabase Postgres", "FastAPI", "OpenAI (gpt-6-luna)", "sqlglot", "React + Vite + TypeScript", "Tailwind CSS"];

export function MethodologyPage() {
  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-lg font-semibold tracking-tight text-[var(--ink)]">
          Verified analytics pipeline behind the chat
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          Rather than guessing figures, every question goes through a tested dbt warehouse, an AST SQL allowlist, and a
          sandboxed read-only PostgreSQL connection before anything is summarized.
        </p>
      </section>

      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-[var(--muted)]">1. Data layer (dbt + Supabase Postgres)</h3>
        <Step number="1" title="Typed seeds & staging validation">
          Raw customer, order, and item CSVs load with explicit types (<code>DECIMAL(10,2)</code>, <code>INTEGER</code>,{" "}
          <code>DATE</code>). 89 dbt tests enforce uniqueness, foreign keys, accepted values, and positive totals.
        </Step>
        <Step number="2" title="Two reconciled marts">
          <code>obt_orders</code> powers order-item, product, trend, and AOV queries; <code>dim_customers</code> keeps all 500
          customers including zero-order accounts. Cross-mart tests guarantee identical revenue and order totals.
        </Step>
        <Step number="3" title="dbt docs drive the LLM prompt">
          Schemas, KPI definitions, and live order-date coverage are read straight from dbt&apos;s generated <code>manifest.json</code>.
        </Step>
      </section>

      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-[var(--muted)]">2. Query & safety layer</h3>
        <Step number="1" title="Multi-turn SQL generation">
          Questions plus up to 4 recent question/SQL turns go to <code>gpt-6-luna</code> (medium reasoning) with grain-safe KPI
          rules and Completed-default revenue semantics.
        </Step>
        <Step number="2" title="AST allowlist & sandboxed execution">
          <code>sqlglot</code> allows only a single read-only query against <code>obt_orders</code> or <code>dim_customers</code>,
          blocking table functions, system catalogs, and multi-statement SQL. Postgres runs inside{" "}
          <code>SET TRANSACTION READ ONLY</code>,{" "}
          <code>search_path = marts</code>, and a 5s <code>statement_timeout</code> (plus 1 bounded repair retry).
        </Step>
        <Step number="3" title="Deterministic UI guards & observability">
          Code enforces KPI/chart/donut/table rules from the actual result shape, guarantees Completed-order disclosure in prose,
          caches identical queries briefly, rate-limits bursts, and emits structured query telemetry logs.
        </Step>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-[var(--muted)]">Stack</h3>
        <div className="flex flex-wrap gap-1.5">
          {STACK.map((item) => (
            <span
              key={item}
              className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--ink)]"
            >
              {item}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
