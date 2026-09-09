/**
 * A P10–P50–P90 interval, drawn on a zero-anchored axis.
 *
 * Decision supported: "how uncertain is this number". The bar is NOT normalised
 * to its own extent — a wide interval looks wide, and an interval that crosses
 * the zero line visibly contains a loss. Weak evidence widens intervals in this
 * product, so this is the component where poor evidence becomes impossible to
 * overlook.
 */
import { type Money } from "@/contracts";
import { intervalBarGeometry } from "./chart-math";
import { minorToNumber, money as fmtMoney } from "./format";

const W = 320;
const H = 46;

export interface IntervalBarProps {
  readonly p10: Money;
  readonly p50: Money;
  readonly p90: Money;
  readonly label: string;
  /** Suppresses the numeric row when the caller already prints the figures. */
  readonly showValues?: boolean;
  readonly idPrefix?: string;
}

export function IntervalBar({ p10, p50, p90, label, showValues = true, idPrefix = "interval" }: IntervalBarProps) {
  const g = intervalBarGeometry({
    p10: minorToNumber(p10),
    p50: minorToNumber(p50),
    p90: minorToNumber(p90),
    width: W,
    height: H,
  });
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;

  return (
    <figure className="min-w-0">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-labelledby={`${titleId} ${descId}`}
        className="h-auto w-full"
        preserveAspectRatio="xMidYMid meet"
      >
        <title id={titleId}>{label}: P10 to P90 interval</title>
        <desc id={descId}>
          {`P10 ${fmtMoney(p10)}, P50 ${fmtMoney(p50)}, P90 ${fmtMoney(p90)}.` +
            (g.straddlesZero ? " The interval crosses zero, so a loss is inside the range." : "")}
        </desc>

        <line
          x1={0}
          x2={W}
          y1={g.barY + g.barHeight / 2}
          y2={g.barY + g.barHeight / 2}
          stroke="var(--color-line)"
          strokeWidth={1}
        />
        <rect
          x={g.barX}
          y={g.barY}
          width={g.barWidth}
          height={g.barHeight}
          rx={2}
          fill="var(--color-accent-soft)"
          stroke="var(--color-accent)"
          strokeWidth={1}
        />
        <line
          x1={g.x50}
          x2={g.x50}
          y1={g.barY - 3}
          y2={g.barY + g.barHeight + 3}
          stroke="var(--color-accent)"
          strokeWidth={2}
        />
        <line
          x1={g.zeroX}
          x2={g.zeroX}
          y1={g.barY - 8}
          y2={g.barY + g.barHeight + 8}
          stroke="var(--color-ink-soft)"
          strokeDasharray="2 2"
          strokeWidth={1}
        />
        <text x={g.zeroX} y={g.axisY + 9} textAnchor="middle" fontSize={8} fill="var(--color-ink-soft)">
          0
        </text>
      </svg>
      {showValues && (
        <figcaption className="mt-1 flex justify-between gap-2 font-mono text-[11px] tabular-nums text-ink-soft">
          <span>P10 {fmtMoney(p10, { compact: true })}</span>
          <span className="text-ink">P50 {fmtMoney(p50, { compact: true })}</span>
          <span>P90 {fmtMoney(p90, { compact: true })}</span>
        </figcaption>
      )}
    </figure>
  );
}
