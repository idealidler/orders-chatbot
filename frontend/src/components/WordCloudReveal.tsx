import { useEffect, useRef, useState } from "react";

type CloudWord = {
  text: string;
  x: number; // %
  y: number; // %
  size: number; // px
  weight: 400 | 500 | 600 | 700;
  rotate: number; // deg
  tone: 1 | 2 | 3;
};

// Carefully spaced analytics-engineering word cloud spanning the empty-state
// canvas around the central prompt block (outer gutters, top band, bottom band).
const CLOUD_WORDS: CloudWord[] = [
  // Top band
  { text: "data", x: 6, y: 6, size: 28, weight: 700, rotate: -5, tone: 1 },
  { text: "star schema", x: 18, y: 5, size: 17, weight: 500, rotate: 3, tone: 3 },
  { text: "modeling", x: 31, y: 7, size: 24, weight: 600, rotate: -2, tone: 2 },
  { text: "sql", x: 44, y: 6, size: 30, weight: 700, rotate: 4, tone: 1 },
  { text: "dbt", x: 56, y: 7, size: 29, weight: 700, rotate: -4, tone: 2 },
  { text: "incremental", x: 69, y: 5, size: 16, weight: 500, rotate: 2, tone: 3 },
  { text: "engineering", x: 83, y: 7, size: 22, weight: 600, rotate: -3, tone: 1 },
  { text: "postgres", x: 94, y: 10, size: 18, weight: 600, rotate: 5, tone: 2 },

  // Upper mid band
  { text: "olap", x: 4, y: 16, size: 19, weight: 600, rotate: 4, tone: 2 },
  { text: "surrogate key", x: 15, y: 15, size: 15, weight: 500, rotate: -3, tone: 3 },
  { text: "obt", x: 27, y: 15, size: 20, weight: 700, rotate: 2, tone: 1 },
  { text: "grain", x: 38, y: 16, size: 18, weight: 600, rotate: -4, tone: 2 },
  { text: "idempotent", x: 50, y: 16, size: 16, weight: 500, rotate: 2, tone: 3 },
  { text: "lineage", x: 62, y: 15, size: 19, weight: 600, rotate: -3, tone: 1 },
  { text: "manifest", x: 74, y: 16, size: 16, weight: 500, rotate: 3, tone: 3 },
  { text: "dag", x: 85, y: 16, size: 23, weight: 700, rotate: -5, tone: 2 },
  { text: "elt", x: 95, y: 21, size: 20, weight: 700, rotate: 4, tone: 1 },

  // Left gutter
  { text: "staging", x: 5, y: 27, size: 19, weight: 600, rotate: -3, tone: 1 },
  { text: "intermediate", x: 9, y: 36, size: 15, weight: 500, rotate: 2, tone: 3 },
  { text: "scd type 2", x: 5, y: 46, size: 16, weight: 600, rotate: -4, tone: 2 },
  { text: "macros", x: 10, y: 55, size: 18, weight: 600, rotate: 3, tone: 1 },
  { text: "jinja", x: 4, y: 64, size: 19, weight: 600, rotate: -5, tone: 2 },
  { text: "not_null", x: 9, y: 73, size: 15, weight: 500, rotate: 2, tone: 3 },
  { text: "backfill", x: 5, y: 82, size: 18, weight: 600, rotate: -3, tone: 1 },

  // Right gutter
  { text: "marts", x: 92, y: 30, size: 21, weight: 700, rotate: -4, tone: 1 },
  { text: "medallion", x: 90, y: 39, size: 15, weight: 500, rotate: 3, tone: 3 },
  { text: "contracts", x: 93, y: 49, size: 16, weight: 600, rotate: -2, tone: 2 },
  { text: "fanout", x: 89, y: 58, size: 18, weight: 600, rotate: 4, tone: 1 },
  { text: "window fn", x: 93, y: 67, size: 16, weight: 500, rotate: -3, tone: 2 },
  { text: "sqlglot", x: 90, y: 76, size: 18, weight: 600, rotate: 3, tone: 3 },
  { text: "columnar", x: 94, y: 85, size: 16, weight: 500, rotate: -4, tone: 2 },

  // Lower band
  { text: "semantic layer", x: 15, y: 80, size: 17, weight: 600, rotate: -2, tone: 2 },
  { text: "data tests", x: 28, y: 78, size: 16, weight: 500, rotate: 3, tone: 3 },
  { text: "reconciliation", x: 42, y: 79, size: 15, weight: 500, rotate: -2, tone: 3 },
  { text: "partition by", x: 56, y: 78, size: 16, weight: 500, rotate: 2, tone: 2 },
  { text: "cte", x: 67, y: 79, size: 24, weight: 700, rotate: -4, tone: 1 },
  { text: "snapshots", x: 78, y: 80, size: 16, weight: 500, rotate: 3, tone: 3 },

  // Bottom band
  { text: "fact", x: 11, y: 90, size: 22, weight: 700, rotate: 4, tone: 1 },
  { text: "dimension", x: 22, y: 92, size: 17, weight: 500, rotate: -3, tone: 2 },
  { text: "dbt", x: 33, y: 89, size: 26, weight: 700, rotate: 2, tone: 1 },
  { text: "freshness", x: 44, y: 92, size: 16, weight: 500, rotate: -2, tone: 3 },
  { text: "sql", x: 54, y: 89, size: 28, weight: 700, rotate: 3, tone: 2 },
  { text: "parquet", x: 65, y: 92, size: 17, weight: 600, rotate: -4, tone: 1 },
  { text: "unique", x: 75, y: 89, size: 16, weight: 500, rotate: 2, tone: 3 },
  { text: "readonly", x: 84, y: 93, size: 15, weight: 500, rotate: -2, tone: 2 },

  // Subtle accents in wider viewports (side margins)
  { text: "seeds", x: 13, y: 24, size: 15, weight: 500, rotate: 3, tone: 3 },
  { text: "ast", x: 86, y: 24, size: 17, weight: 600, rotate: -3, tone: 2 },
  { text: "aov", x: 14, y: 66, size: 17, weight: 600, rotate: 4, tone: 1 },
  { text: "nullif", x: 84, y: 66, size: 16, weight: 500, rotate: -4, tone: 3 },
  { text: "warehouse", x: 16, y: 45, size: 15, weight: 500, rotate: 2, tone: 3 },
  { text: "materialized", x: 83, y: 45, size: 14, weight: 500, rotate: -2, tone: 3 },
  { text: "schema", x: 15, y: 31, size: 16, weight: 500, rotate: -3, tone: 2 },
  { text: "metrics", x: 84, y: 32, size: 17, weight: 600, rotate: 3, tone: 1 },
  { text: "allowlist", x: 14, y: 58, size: 14, weight: 500, rotate: -2, tone: 3 },
  { text: "group by", x: 84, y: 52, size: 15, weight: 500, rotate: 2, tone: 2 },
  { text: "observability", x: 35, y: 94, size: 14, weight: 500, rotate: -1, tone: 3 },
  { text: "modeling", x: 70, y: 85, size: 19, weight: 600, rotate: -3, tone: 2 },
  { text: "data", x: 24, y: 85, size: 20, weight: 700, rotate: 3, tone: 1 },
];

const EXCLUDE_SELECTOR = "button, a, form, header, input, textarea, #ask, [data-reveal-exclude]";

/** Hidden analytics-engineering word cloud revealed by a soft morphing torch
 * following the cursor across empty background space on the home screen. */
export function WordCloudReveal({
  containerRef,
}: {
  containerRef: React.RefObject<HTMLElement | null>;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const blobRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  const target = useRef({ x: -300, y: -300 });
  const current = useRef({ x: -300, y: -300 });
  const visibleRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!canHover || reducedMotion) return;

    function setShown(next: boolean) {
      if (visibleRef.current === next) return;
      visibleRef.current = next;
      setVisible(next);
    }

    function applyPosition(x: number, y: number) {
      if (layerRef.current) {
        layerRef.current.style.setProperty("--mx", `${x}px`);
        layerRef.current.style.setProperty("--my", `${y}px`);
      }
      if (blobRef.current) {
        blobRef.current.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }
    }

    function animate() {
      const ease = 0.14;
      current.current.x += (target.current.x - current.current.x) * ease;
      current.current.y += (target.current.y - current.current.y) * ease;
      applyPosition(current.current.x, current.current.y);

      const dx = Math.abs(target.current.x - current.current.x);
      const dy = Math.abs(target.current.y - current.current.y);
      if (dx > 0.2 || dy > 0.2) {
        rafRef.current = window.requestAnimationFrame(animate);
      } else {
        rafRef.current = null;
      }
    }

    function onMove(e: PointerEvent) {
      const hitTarget = e.target as Element | null;
      if (hitTarget?.closest(EXCLUDE_SELECTOR)) {
        setShown(false);
        return;
      }
      const rect = container!.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (!visibleRef.current) {
        current.current.x = x;
        current.current.y = y;
        applyPosition(x, y);
      }
      target.current.x = x;
      target.current.y = y;
      setShown(true);

      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(animate);
      }
    }

    function onLeave() {
      setShown(false);
    }

    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    return () => {
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [containerRef]);

  return (
    <>
      <div
        ref={layerRef}
        aria-hidden="true"
        className={`wc-layer ${visible ? "is-visible" : ""}`}
      >
        {CLOUD_WORDS.map((word, idx) => (
          <span
            key={`${word.text}-${idx}`}
            className={`wc-word wc-tone-${word.tone}`}
            style={{
              left: `${word.x}%`,
              top: `${word.y}%`,
              fontSize: `${word.size}px`,
              fontWeight: word.weight,
              transform: `translate(-50%, -50%) rotate(${word.rotate}deg)`,
            }}
          >
            {word.text}
          </span>
        ))}
      </div>

      <div
        ref={blobRef}
        aria-hidden="true"
        className={`wc-blob-shape ${visible ? "is-visible" : ""}`}
      />
    </>
  );
}
