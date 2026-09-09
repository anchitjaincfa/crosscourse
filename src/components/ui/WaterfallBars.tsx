/**
 * The settlement waterfall, drawn in the order the money actually moves.
 *
 * Decision supported: "who gets paid, out of what, in what order". The order is
 * fixed by this component and labelled on screen:
 *
 *   gross → platform fees → affiliate (on the NET) → co-producers (on the
 *   post-affiliate remainder) → producer residual
 *
 * An earlier draft of this product applied the affiliate rate to the gross,
 * which silently misstates every split. Drawing the order of operations is how
 * that error stays impossible to reintroduce quietly.
 */
import { SETTLEMENT_ORDER, type Money } from "@/contracts";
import { waterfallGeometry, type WaterfallStep } from "./chart-math";
import { minorToNumber, money as fmtMoney, truncate } from "./format";

const W = 520;
const H = 190;

export interface WaterfallBarsProps {
  readonly gross: Money;
  readonly platformFees: Money;
  readonly affiliate: Money;
  readonly coProducers: Money;
  readonly producerResidual: Money;
  readonly idPrefix?: string;
}

const STEP_FILL: Record<string, string> = {
  gross: "var(--color-accent)",
  platform_fees: "var(--color-warn)",
  affiliate: "var(--color-warn)",
  co_producers: "var(--color-warn)",
  producer_residual: "var(--color-good)",
};

export function WaterfallBars({
  gross,
  platformFees,
  affiliate,
  coProducers,
  producerResidual,
  idPrefix = "waterfall",
}: WaterfallBarsProps) {
  const steps: readonly WaterfallStep[] = [
    { key: "gross", label: "Gross", amount: minorToNumber(gross), kind: "total" },
    { key: "platform_fees", label: "Platform fees", amount: minorToNumber(platformFees), kind: "deduction" },
    { key: "affiliate", label: "Affiliate", amount: minorToNumber(affiliate), kind: "deduction" },
    { key: "co_producers", label: "Co-producers", amount: minorToNumber(coProducers), kind: "deduction" },
    { key: "producer_residual", label: "Producer residual", amount: minorToNumber(producerResidual), kind: "residual" },
  ];
  const amounts: Record<string, Money> = {
    gross,
    platform_fees: platformFees,
    affiliate,
    co_producers: coProducers,
    producer_residual: producerResidual,
  };

  const g = waterfallGeometry(steps, { width: W, height: H, barGap: 18 });
  const titleId = `${idPrefix}-title`;
  const descId = `${idPrefix}-desc`;

  return (
    <figure className="min-w-0">
      <div className="min-w-0 overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full min-w-[460px]"
        >
          <title id={titleId}>Settlement waterfall</title>
          <desc id={descId}>
            {steps
              .map((s) => `${s.label} ${fmtMoney(amounts[s.key] ?? gross)}`)
              .join(", ") + ". Fees come out of gross, the affiliate is paid on the net, co-producers on the post-affiliate remainder, and the producer takes the residual."}
          </desc>

          <line x1={0} x2={W} y1={g.baselineY} y2={g.baselineY} stroke="var(--color-line)" strokeWidth={1} />
          {g.bars.map((bar, i) => (
            <g key={bar.key}>
              <rect
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                rx={2}
                fill={STEP_FILL[bar.key] ?? "var(--color-accent)"}
                fillOpacity={bar.kind === "deduction" ? 0.28 : 0.6}
                stroke={STEP_FILL[bar.key] ?? "var(--color-accent)"}
                strokeWidth={1}
              />
              <text
                x={bar.x + bar.width / 2}
                y={H - 6}
                textAnchor="middle"
                fontSize={9}
                fill="var(--color-ink-soft)"
              >
                {i + 1}. {truncate(bar.label, 16)}
              </text>
              <text
                x={bar.x + bar.width / 2}
                y={Math.max(bar.y - 4, 9)}
                textAnchor="middle"
                fontSize={9}
                fill="var(--color-ink)"
              >
                {fmtMoney(amounts[bar.key] ?? gross, { compact: true })}
              </text>
            </g>
          ))}
        </svg>
      </div>
      <figcaption className="mt-1 text-[11px] leading-4 text-ink-soft">
        Order of operations: {SETTLEMENT_ORDER.join(" → ").replace(/_/g, " ")}.
      </figcaption>
    </figure>
  );
}
