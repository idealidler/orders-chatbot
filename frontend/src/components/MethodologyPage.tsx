import type { DataProfile } from "../api";
import { int } from "./dashboard/helpers";

function Step({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[11px] font-semibold tabular-nums text-[var(--ink)]">
        {number}
      </span>
      <div>
        <p className="text-[13.5px] font-semibold text-[var(--ink)]">{title}</p>
        <div className="mt-0.5 text-xs leading-relaxed text-[var(--muted)]">{children}</div>
      </div>
    </div>
  );
}

const STACK = [
  "dbt-postgres",
  "Supabase Postgres",
  "FastAPI",
  "OpenAI (gpt-6-luna)",
  "sqlglot",
  "React 19",
  "TypeScript",
  "Tailwind CSS",
];

export function MethodologyPage({ dataProfile }: { dataProfile?: DataProfile | null }) {
  const customerCount =
    dataProfile && dataProfile.total_customers > 0
      ? int(dataProfile.total_customers)
      : "all registered";

  return (
    <div className="space-y-8">
      <section>
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[var(--ink)]">
          Verified analytics pipeline
        </h2>
        <p className="mt-2 text-[13.5px] leading-relaxed text-[var(--muted)]">
          Both the Overview ledger and SQL chat read from the same Supabase Postgres warehouse, tested dbt models, and
          Completed-only revenue definition.
        </p>
      </section>

      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-[var(--muted)]">Data layer (dbt and Supabase Postgres)</h3>
        <Step number="1" title="Append-only ingestion and staging">
          Historical seeds and daily synthetic batches land in <code>raw.*</code> with an audit log in{" "}
          <code>raw.ingestion_runs</code>. Staging views deduplicate the latest state per business key with explicit
          types (<code>DECIMAL(10,2)</code>, <code>INTEGER</code>, <code>DATE</code>).
        </Step>
        <Step number="2" title="Core star schema and chat marts">
          <code>core.fct_orders</code>, <code>core.fct_order_items</code>, <code>core.dim_customers</code>, and{" "}
          <code>core.dim_products</code> power the Overview dashboard directly and feed two reconciled chat marts (
          <code>marts.obt_orders</code> and <code>marts.dim_customers</code> retaining {customerCount} accounts).
        </Step>
        <Step number="3" title="dbt manifest grounds SQL generation">
          Column descriptions, grain rules, and live order-date coverage are pulled directly from dbt&apos;s generated{" "}
          <code>manifest.json</code>.
        </Step>
      </section>

      <section className="space-y-4">
        <h3 className="text-xs font-semibold text-[var(--muted)]">Query safety and presentation layer</h3>
        <Step number="1" title="Context-aware SQL generation">
          Questions plus up to 4 prior question/SQL turns go to <code>gpt-6-luna</code> (medium reasoning) with explicit
          grain guards and Completed-default revenue semantics.
        </Step>
        <Step number="2" title="AST allowlist and read-only sandbox">
          <code>sqlglot</code> restricts execution to a single read-only query against <code>obt_orders</code> or{" "}
          <code>dim_customers</code>. Postgres runs under <code>SET TRANSACTION READ ONLY</code>,{" "}
          <code>search_path = marts</code>, and a 5s <code>statement_timeout</code>, with one bounded retry on SQL error.
        </Step>
        <Step number="3" title="Deterministic display and honesty checks">
          The backend enforces chart/KPI/table rules from result shape and ensures Completed-order scope is disclosed in
          prose. The Overview timeline preserves missing calendar months as explicit gaps and annotates partial or
          anomalous periods rather than smoothing them away.
        </Step>
      </section>

      <section>
        <h3 className="mb-2 text-xs font-semibold text-[var(--muted)]">Technology stack</h3>
        <div className="flex flex-wrap gap-1.5">
          {STACK.map((item) => (
            <span
              key={item}
              className="rounded border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)]"
            >
              {item}
            </span>
          ))}
        </div>
      </section>
    </div>
  );
}
