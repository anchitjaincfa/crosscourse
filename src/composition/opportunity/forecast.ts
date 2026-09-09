/**
 * RUNNING A FORECAST FOR AN OPPORTUNITY — once, here, for every surface.
 *
 * No page computes a number. The list, the detail page and the scenario
 * comparison all call into this module with the same seed and the same draw
 * count, so the P50 on the table is the same P50 on the detail page. Two pages
 * computing the same number two ways is the failure this architecture exists to
 * prevent, and a memo keyed on the whole request is what makes "the same" cheap.
 *
 * A forecast can legitimately not exist. When no settlement rule covers the
 * edition's dimensions, quoting fails closed and this module returns a refusal
 * carrying `NO_RULE` — never a number priced under some other territory's fee
 * schedule.
 */
import {
  REPORTING_CURRENCY,
  canonical,
  money,
  refused,
  toMinor,
  type AssumptionSet,
  type CostInputs,
  type ForecastRequest,
  type ForecastResult,
  type FunnelInputs,
  type ISODate,
  type Money,
  type OpportunityId,
  type Ppm,
  type TenantId,
  type WriteOutcome,
} from "@/contracts";
import { HORIZON_MONTHS, centralValue, runForecast } from "@/engine/forecast";
import { mapAssumptionSet, type MappedAssumptionSet } from "./assumptions";
import { rankingValueOf, type ForecastStage } from "./ranking";
import {
  settlementPort,
  type PricingBasis,
  type SaleShape,
} from "./pricing";

export { HORIZON_MONTHS };

/**
 * DRAW COUNT AND SEED, both stated on screen wherever a number from them is shown.
 *
 * Taken from the canonical determinism fixture rather than tuned to a page's
 * time budget, so the console and the engine's own tests are talking about the
 * same forecast. Fixed seed + fixed draws means a reload reproduces the number
 * exactly; a figure that quietly moves between two page views is not a forecast,
 * it is noise with a currency symbol.
 */
export const DESK_DRAWS: number = canonical.CANONICAL_DRAWS;
/**
 * The coarser count used only for the walk-away sweep, which runs a dozen
 * forecasts to bisect one threshold. Rendered next to the result, never implied.
 */
export const SWEEP_DRAWS = 1_000;
export const DESK_SEED: number = canonical.CANONICAL_SEED;

export interface ForecastArgs {
  readonly tenantId: TenantId;
  readonly opportunityId: OpportunityId;
  readonly stage: ForecastStage;
  readonly asOf: ISODate;
  readonly assumptionSet: AssumptionSet;
  readonly costs: CostInputs;
  readonly funnel: FunnelInputs;
  readonly basis: PricingBasis;
  readonly sale: SaleShape;
  readonly draws?: number;
  readonly seed?: number;
}

export interface OpportunityForecast {
  readonly result: ForecastResult;
  readonly mapped: MappedAssumptionSet;
  readonly draws: number;
  readonly seed: number;
  readonly asOf: ISODate;
  readonly basis: PricingBasis;
  readonly sale: SaleShape;
  /** The ranking key's value for this stage. Never a blended figure. */
  readonly rankingValue: Money;
  /** Central realised price, in minor units — the gross the waterfall quotes. */
  readonly centralGross: Money;
}

const cache = new Map<string, WriteOutcome<OpportunityForecast>>();

const keyOf = (args: ForecastArgs): string =>
  [
    args.opportunityId,
    args.assumptionSet.id,
    args.assumptionSet.version,
    args.stage,
    args.asOf,
    args.draws ?? DESK_DRAWS,
    args.seed ?? DESK_SEED,
    args.basis.rule.id,
    args.sale.coProducerPpm,
    args.sale.affiliatePartyId ?? "-",
  ].join("|");

/**
 * DILIGENCE IS SUNK ONCE COMMITTED. The engine asserts it, and the corpus
 * already zeroes it for committed rows; this keeps the invariant true even if a
 * caller hands over a cost set from a different stage.
 */
function costsForStage(costs: CostInputs, stage: ForecastStage): CostInputs {
  if (stage !== "committed") return costs;
  if (toMinor(costs.diligence) === 0n) return costs;
  return { ...costs, diligence: money(0n, costs.diligence.currency) };
}

export function forecastOpportunity(args: ForecastArgs): WriteOutcome<OpportunityForecast> {
  const key = keyOf(args);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;

  const draws = args.draws ?? DESK_DRAWS;
  const seed = args.seed ?? DESK_SEED;
  const mapped = mapAssumptionSet(args.assumptionSet, {
    stage: args.stage,
    listPriceMinor: Number(toMinor(args.funnel.listPrice)),
  });

  const request: ForecastRequest = {
    tenantId: args.tenantId,
    opportunityId: args.opportunityId,
    stage: args.stage,
    asOf: args.asOf,
    seed,
    draws,
    assumptionSet: mapped.set,
    costs: costsForStage(args.costs, args.stage),
    funnel: args.funnel,
    ruleSnapshotId: args.basis.rule.id,
  };

  let outcome: WriteOutcome<OpportunityForecast>;
  try {
    const result = runForecast(request, {
      settlement: settlementPort(args.basis, args.sale),
    });
    const priceInput = mapped.set.inputs.find((i) => i.id === "price");
    const centralMinor = priceInput === undefined ? 0 : Math.max(0, Math.round(centralValue(priceInput)));
    outcome = {
      ok: true,
      value: {
        result,
        mapped,
        draws,
        seed,
        asOf: args.asOf,
        basis: args.basis,
        sale: args.sale,
        rankingValue: rankingValueOf(result, args.stage),
        centralGross: money(BigInt(centralMinor), REPORTING_CURRENCY),
      },
    };
  } catch (error) {
    // The engine fails loudly on a violated invariant rather than clamping. A
    // surface must show that, not a blank panel.
    outcome = refused<OpportunityForecast>(
      "NO_RULE",
      `The forecast engine refused this request: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  cache.set(key, outcome);
  return outcome;
}

/* ------------------------------------------------------------- walk-away line */

export interface WalkAwayLine {
  /** Minimum co-producer share, integer ppm, at which the key stays positive. */
  readonly minimumSharePpm: Ppm | null;
  /** The share the current plan assumes. */
  readonly currentSharePpm: Ppm;
  readonly resolutionPpm: Ppm;
  readonly draws: number;
  /** True when even a 100% co-producer share leaves the key negative. */
  readonly neverPositive: boolean;
  readonly keyLabel: string;
}

const SWEEP_RESOLUTION_PPM = 10_000;

/**
 * THE WALK-AWAY LINE — the lowest co-producer share at which the stage's
 * ranking-key contribution is still positive.
 *
 * Below this share the operator is producing an edition that loses money on its
 * own central case, which is the moment to walk away from the deal rather than
 * negotiate harder. The sweep is monotone in the share (a larger share of the
 * post-affiliate remainder can only raise the operator's receipt), so a
 * bisection is exact for the grid it reports.
 *
 * It runs at a REDUCED draw count and a stated resolution, because it runs a
 * dozen forecasts. Both figures are rendered next to the number.
 */
export function walkAwayLine(args: ForecastArgs, keyLabel: string): WalkAwayLine | null {
  const evaluate = (sharePpm: Ppm): boolean => {
    const outcome = forecastOpportunity({
      ...args,
      draws: SWEEP_DRAWS,
      sale: { ...args.sale, coProducerPpm: sharePpm },
    });
    if (!outcome.ok) return false;
    return toMinor(outcome.value.rankingValue) > 0n;
  };

  if (!evaluate(1_000_000)) {
    return {
      minimumSharePpm: null,
      currentSharePpm: args.sale.coProducerPpm,
      resolutionPpm: SWEEP_RESOLUTION_PPM,
      draws: SWEEP_DRAWS,
      neverPositive: true,
      keyLabel,
    };
  }

  let low = 0;
  let high = 1_000_000;
  if (evaluate(0)) {
    return {
      minimumSharePpm: 0,
      currentSharePpm: args.sale.coProducerPpm,
      resolutionPpm: SWEEP_RESOLUTION_PPM,
      draws: SWEEP_DRAWS,
      neverPositive: false,
      keyLabel,
    };
  }
  while (high - low > SWEEP_RESOLUTION_PPM) {
    const mid = Math.round((low + high) / 2 / SWEEP_RESOLUTION_PPM) * SWEEP_RESOLUTION_PPM;
    if (mid <= low || mid >= high) break;
    if (evaluate(mid)) high = mid;
    else low = mid;
  }
  return {
    minimumSharePpm: high,
    currentSharePpm: args.sale.coProducerPpm,
    resolutionPpm: SWEEP_RESOLUTION_PPM,
    draws: SWEEP_DRAWS,
    neverPositive: false,
    keyLabel,
  };
}
