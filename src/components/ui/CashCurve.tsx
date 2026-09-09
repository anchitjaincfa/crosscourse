/**
 * Cumulative cash over the forecast horizon.
 *
 * Decision supported: "can I fund this before it pays me back". The trough is
 * marked because peak working capital is one of the three numbers this product
 * refuses to blend away, and break-even is marked because "profitable
 * eventually" and "fundable now" are different questions with different answers.
 */
import { type MonthlyProjection } from "@/contracts";
import { cashCurveGeometry } from "./chart-math";
import { minorToNumber, money as fmtMoney, monthLabel } from "./format";

const W = 560;
const H = 190;

export interface CashCurveProps {
  readonly monthly: readonly MonthlyProjection[];
  readonly idPrefix?: string;
}

export function CashCurve({ monthly, idPrefix = "cash-curve" }: CashCurveProps) {
  const g = cashCurveGeometry(
    monthly.map((m) => ({ monthIndex: m.monthIndex, cumulative: minorToNumber(m.cumulativeCash) })),
    { width: W, height: H },
  );
  const byIndex = new Map(monthly.map((m) => [m.monthIndex, m]));
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;

  if (monthly.length === 0) {
    return <p className="text-[12px] text-ink-soft">No monthly projection in this forecast.</p>;
  }

  const troughMonth = g.trough === null ? undefined : byIndex.get(g.trough.monthIndex);
  const breakEvenMonth = g.breakEven === null ? undefined : byIndex.get(g.breakEven.monthIndex);

  return (
    <figure className="min-w-0">
      <div className="min-w-0 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full min-w-[440px]"
        >
          <title id={titleId}>Cumulative cash by month</title>
          <desc id={descId}>
            {(troughMonth === undefined || g.trough === null
              ? "No trough."
              : `Deepest cumulative cash ${fmtMoney(troughMonth.cumulativeCash)} in ${monthLabel(troughMonth.month)}.`) +
              " " +
              (breakEvenMonth === undefined
                ? "Cumulative cash does not return to zero within the horizon."
                : `Break-even in ${monthLabel(breakEvenMonth.month)}.`)}
          </desc>

          <line x1={0} x2={W} y1={g.zeroY} y2={g.zeroY} stroke="var(--color-line)" strokeWidth={1} />
          <text x={2} y={g.zeroY - 3} fontSize={8} fill="var(--color-ink-soft)">
            0
          </text>

          {g.path !== "" && (
            <path d={g.path} fill="none" stroke="var(--color-accent)" strokeWidth={1.6} strokeLinejoin="round" />
          )}

          {g.trough !== null && (
            <g>
              <line
                x1={g.trough.x}
                x2={g.trough.x}
                y1={g.zeroY}
                y2={g.trough.y}
                stroke="var(--color-bad)"
                strokeDasharray="2 2"
                strokeWidth={1}
              />
              <circle cx={g.trough.x} cy={g.trough.y} r={3.2} fill="var(--color-bad)" />
              <text x={g.trough.x} y={Math.min(g.trough.y + 13, H - 3)} textAnchor="middle" fontSize={9} fill="var(--color-bad)">
                trough
              </text>
            </g>
          )}

          {g.breakEven !== null && (
            <g>
              <rect
                x={g.breakEven.x - 3.4}
                y={g.breakEven.y - 3.4}
                width={6.8}
                height={6.8}
                fill="var(--color-good)"
              />
              <text x={g.breakEven.x} y={Math.max(g.breakEven.y - 7, 9)} textAnchor="middle" fontSize={9} fill="var(--color-good)">
                break-even
              </text>
            </g>
          )}
        </svg>
      </div>
      <figcaption className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-soft">
        <span>
          Trough:{" "}
          {troughMonth === undefined
            ? "—"
            : `${fmtMoney(troughMonth.cumulativeCash)} · ${monthLabel(troughMonth.month)}`}
        </span>
        <span>
          Break-even:{" "}
          {breakEvenMonth === undefined ? "not within horizon" : monthLabel(breakEvenMonth.month)}
        </span>
      </figcaption>
    </figure>
  );
}
