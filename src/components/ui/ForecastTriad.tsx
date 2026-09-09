/**
 * The three forecast numbers, side by side and equally weighted.
 *
 * Decision supported: "is this worth making". The three numbers are NEVER
 * combined into one:
 *
 *   1. contribution over twelve months (P50, or expected value for prospects)
 *   2. probability of loss
 *   3. P90 peak working capital
 *
 * A median is not risk-adjusted, so "risk-adjusted P50" does not exist in this
 * product. Blending these would hide exactly the case this business dies of: a
 * healthy median sitting on top of a fundable-only-if-nothing-goes-wrong cash
 * trough.
 *
 * Stage changes the ranking key, not the layout. Prospects rank by EXPECTED
 * contribution — with a rights-close probability below 0.5 the median collapses
 * to minus the diligence cost for every prospect and the ranking becomes
 * meaningless — with P50-conditional-on-close shown as the secondary figure.
 */
import { type ForecastResult } from "@/contracts";
import { Metric, MetricRow } from "./Primitives";
import { money as fmtMoney, probabilityFromPpm } from "./format";
import { IntervalBar } from "./IntervalBar";

export interface ForecastTriadProps {
  readonly result: ForecastResult;
  /** Defaults to the stage recorded on the result. */
  readonly stage?: "prospect" | "committed";
  readonly showInterval?: boolean;
  readonly idPrefix?: string;
}

export function ForecastTriad({ result, stage, showInterval = true, idPrefix = "triad" }: ForecastTriadProps) {
  const effectiveStage = stage ?? result.stage;
  const isProspect = effectiveStage === "prospect";

  const contributionLabel = isProspect
    ? "Expected 12-month contribution"
    : "P50 12-month contribution";
  const contributionValue = isProspect ? result.contributionExpected : result.contributionP50;
  const contributionSub = isProspect ? (
    <>
      Ranking key for prospects. P50 conditional on close:{" "}
      <span className="tabular-nums">
        {result.contributionP50ConditionalOnClose === undefined
          ? "—"
          : fmtMoney(result.contributionP50ConditionalOnClose)}
      </span>
      . Unconditional P50 is not the ranking key: below a 0.5 close probability it collapses to
      minus the diligence cost for every prospect.
    </>
  ) : (
    <>Ranking key for committed editions. A median, not a risk-adjusted figure.</>
  );

  return (
    <div className="flex flex-col gap-3">
      <MetricRow>
        <Metric
          label={contributionLabel}
          value={fmtMoney(contributionValue)}
          sublabel={contributionSub}
          tone="neutral"
        />
        <Metric
          label="Probability of loss"
          value={probabilityFromPpm(result.lossProbabilityPpm)}
          sublabel="Share of draws where twelve-month contribution finishes below zero. Reported separately, never netted against the median."
          tone={result.lossProbabilityPpm >= 300_000 ? "bad" : result.lossProbabilityPpm >= 150_000 ? "warn" : "neutral"}
        />
        <Metric
          label="P90 peak working capital"
          value={fmtMoney(result.peakWorkingCapitalP90)}
          sublabel={
            isProspect
              ? "Conditional on the rights closing. The cash you must be able to fund before this pays back."
              : "The cash you must be able to fund before this pays back."
          }
          tone="neutral"
        />
      </MetricRow>

      <p className="text-[11px] leading-4 text-ink-soft">
        These three numbers are reported separately and are never combined. A median is not
        risk-adjusted: a P50 that looks healthy tells you nothing about the probability of loss or
        the size of the trough you have to fund on the way there.
      </p>

      {showInterval && (
        <div className="max-w-md">
          <IntervalBar
            p10={result.contributionP10}
            p50={result.contributionP50}
            p90={result.contributionP90}
            label="Twelve-month contribution"
            idPrefix={`${idPrefix}-interval`}
          />
          <p className="mt-1 text-[11px] text-ink-soft">
            Interval width comes from the inputs&rsquo; own evidence grades. Widest input grade:{" "}
            <span className="font-semibold">{result.widestInputGrade}</span> — shown to explain the
            width, never blended into the numbers above.
          </p>
        </div>
      )}
    </div>
  );
}
