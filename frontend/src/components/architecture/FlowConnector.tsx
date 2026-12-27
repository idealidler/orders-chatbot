export function HorizontalConnector({
  active,
  passed,
  delay = 0,
}: {
  active: boolean;
  passed: boolean;
  delay?: number;
}) {
  const strokeColor = passed ? "var(--accent)" : "var(--border-strong)";

  return (
    <div aria-hidden="true" className="hidden w-7 shrink-0 items-center justify-center md:flex">
      <svg viewBox="0 0 28 16" className="h-4 w-7 overflow-visible" fill="none">
        <path
          d="M 1 8 H 22"
          stroke={strokeColor}
          strokeOpacity={passed ? 0.35 : 0.9}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray={passed ? undefined : "3 3"}
        />
        <path
          d="M 1 8 H 22"
          stroke="var(--accent)"
          strokeOpacity={passed ? (active ? 1 : 0.65) : 0.3}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeDasharray="6 10"
          className="arch-dash-flow motion-reduce:hidden"
          style={{ animationDelay: `${delay}s` }}
        />
        <path
          d="M 19 4.25 L 24.5 8 L 19 11.75"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/**
 * Clean rounded elbow connecting stage 03 (end of row 1, col 3 center)
 * down and across to stage 04 (start of row 2, col 1 center).
 * Uses the exact same 3-column CSS grid tracks so alignment is exact at every width.
 */
export function RowTurnConnector({ passed }: { passed: boolean }) {
  const strokeColor = passed ? "var(--accent)" : "var(--border-strong)";
  const lineStyle = passed ? "solid" : "dashed";
  const lineOpacity = passed ? 0.35 : 0.85;

  return (
    <div
      aria-hidden="true"
      className="hidden h-7 w-full grid-cols-[1fr_28px_1fr_28px_1fr] md:grid"
    >
      {/* Left elbow (col 1 center → right edge of col 1, then down to arrowhead) */}
      <div className="relative col-start-1">
        <div
          className="absolute bottom-[3px] left-1/2 right-0 top-[13px] rounded-tl-md border-l-[1.5px] border-t-[1.5px]"
          style={{
            borderColor: strokeColor,
            borderStyle: lineStyle,
            opacity: lineOpacity,
          }}
        />
        <svg
          viewBox="0 0 12 8"
          className="absolute bottom-0 left-1/2 h-2 w-3 -translate-x-1/2"
          fill="none"
        >
          <path
            d="M 1.5 1.5 L 6 6.5 L 10.5 1.5"
            stroke={strokeColor}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* Horizontal span (exact width of gap + col 2 + gap) */}
      <div className="relative col-start-2 col-end-5">
        <div
          className="absolute left-0 right-0 top-[13px] border-t-[1.5px]"
          style={{
            borderColor: strokeColor,
            borderStyle: lineStyle,
            opacity: lineOpacity,
          }}
        />
        {/* Animated flow overlay (x1=100% → x2=0% flows leftward from 03 to 04) */}
        <svg
          className="pointer-events-none absolute left-0 right-0 top-[12.75px] h-[2px] w-full overflow-visible motion-reduce:hidden"
          fill="none"
        >
          <line
            x1="100%"
            y1="1"
            x2="0%"
            y2="1"
            stroke="var(--accent)"
            strokeOpacity={passed ? 0.9 : 0.3}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeDasharray="6 10"
            className="arch-dash-flow"
          />
        </svg>
      </div>

      {/* Right elbow (col 3 center down to rail, then left to left edge of col 3) */}
      <div className="relative col-start-5">
        <div
          className="absolute bottom-[13.5px] left-0 right-1/2 top-0 rounded-br-md border-b-[1.5px] border-r-[1.5px]"
          style={{
            borderColor: strokeColor,
            borderStyle: lineStyle,
            opacity: lineOpacity,
          }}
        />
      </div>
    </div>
  );
}

export function VerticalConnector({
  passed,
  delay = 0,
}: {
  passed: boolean;
  delay?: number;
}) {
  const strokeColor = passed ? "var(--accent)" : "var(--border-strong)";

  return (
    <div aria-hidden="true" className="flex h-6 w-full items-center justify-center md:hidden">
      <svg viewBox="0 0 16 24" className="h-6 w-4 overflow-visible" fill="none">
        <path
          d="M 8 1 V 18"
          stroke={strokeColor}
          strokeOpacity={passed ? 0.35 : 0.9}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray={passed ? undefined : "3 3"}
        />
        <path
          d="M 8 1 V 18"
          stroke="var(--accent)"
          strokeOpacity={passed ? 0.9 : 0.3}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeDasharray="6 10"
          className="arch-dash-flow motion-reduce:hidden"
          style={{ animationDelay: `${delay}s` }}
        />
        <path
          d="M 4.5 15 L 8 20.5 L 11.5 15"
          stroke={strokeColor}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}
