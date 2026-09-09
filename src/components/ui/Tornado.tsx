/**
 * One-at-a-time sensitivity.
 *
 * Decision supported: "which single assumption would change my mind". Bars are
 * ordered by absolute swing, so the input worth spending diligence money on is
 * at the top. The centre line is the base case: a bar that never crosses it
 * cannot turn the decision around on its own. Each bar carries its own evidence
 * grade, because a huge swing on a grade-D input is a research task, not a risk.
 */
import { type Money, type SensitivityBar } from "@/contracts";
import { tornadoGeometry } from "./chart-math";
import { minorToNumber, money as fmtMoney, truncate } from "./format";
import { EvidenceChip } from "./EvidenceChip";

const W = 480;
const LABEL_W = 150;

export interface TornadoProps {
  readonly bars: readonly SensitivityBar[];
  /** Base case the bars diverge around — normally the P50 contribution. */
  readonly centre: Money;
  readonly idPrefix?: string;
}

export function Tornado({ bars, centre, idPrefix = "tornado" }: TornadoProps) {
  const geometry = tornadoGeometry(
    bars.map((bar) => ({
      id: bar.inputId,
      label: bar.label,
      low: minorToNumber(bar.lowContribution),
      high: minorToNumber(bar.highContribution),
    })),
    { width: W - LABEL_W, rowHeight: 16, rowGap: 8 },
  );
  const byId = new Map(bars.map((bar) => [bar.inputId, bar]));
  const height = geometry.chartHeight;
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;

  if (bars.length === 0) {
    return <p className="text-[12px] text-ink-soft">No sensitivity bars in this forecast.</p>;
  }

  return (
    <div className="min-w-0">
      <div className="min-w-0 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${height}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full min-w-[420px]"
        >
          <title id={titleId}>One-at-a-time sensitivity of contribution</title>
          <desc id={descId}>
            {`Bars ordered by absolute swing around a base case of ${fmtMoney(centre)}. ` +
              geometry.rows
                .map(
                  (row) =>
                    `${row.label}: ${fmtMoney(byId.get(row.id)?.lowContribution ?? centre)} to ${fmtMoney(
                      byId.get(row.id)?.highContribution ?? centre,
                    )}.`,
                )
                .join(" ")}
          </desc>

          <line
            x1={LABEL_W + geometry.centreX}
            x2={LABEL_W + geometry.centreX}
            y1={0}
            y2={height}
            stroke="var(--color-ink-soft)"
            strokeDasharray="2 2"
            strokeWidth={1}
          />
          {geometry.rows.map((row) => (
            <g key={row.id}>
              <text
                x={LABEL_W - 8}
                y={row.y + row.height * 0.72}
                textAnchor="end"
                fontSize={10}
                fill="var(--color-ink-soft)"
              >
                {truncate(row.label, 26)}
              </text>
              <rect
                x={LABEL_W + row.x}
                y={row.y}
                width={row.width}
                height={row.height}
                rx={2}
                fill="var(--color-accent-soft)"
                stroke="var(--color-accent)"
                strokeWidth={1}
              />
            </g>
          ))}
        </svg>
      </div>

      <ul className="mt-2 flex flex-col gap-1">
        {geometry.rows.map((row) => {
          const bar = byId.get(row.id);
          if (bar === undefined) return null;
          return (
            <li key={row.id} className="flex flex-wrap items-center gap-2 text-[11px] text-ink-soft">
              <EvidenceChip grade={bar.grade} inputLabel={bar.label} />
              <span className="text-ink">{bar.label}</span>
              <span className="font-mono tabular-nums">
                {fmtMoney(bar.lowContribution, { compact: true })} → {fmtMoney(bar.highContribution, { compact: true })}
              </span>
              <span className="font-mono tabular-nums">swing {fmtMoney(bar.swing, { compact: true })}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
