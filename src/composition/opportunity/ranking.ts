/**
 * RANKING KEYS — the one place the desk decides what "best" means.
 *
 * The two stages rank by DIFFERENT keys, and that is not a bug:
 *
 *   prospect   -> `contributionExpected`
 *   committed  -> `contributionP50`
 *
 * With a rights-close probability below 0.5, more than half of a prospect's
 * draws end at exactly minus the diligence cost, so its median IS minus the
 * diligence cost — the same number for every prospect in the pipeline, and the
 * ranking degenerates into "whoever has the cheapest diligence". The expected
 * value still separates them because it integrates the closed tail. A committed
 * opportunity has q = 1, so its median is well behaved and is the honest central
 * estimate.
 *
 * There is no "risk-adjusted P50" and none may be added: a median is not
 * risk-adjusted. P(loss) and P90 peak working capital sit BESIDE the ranking
 * key, equally weighted and never blended into it.
 *
 * Everything here is pure and covered by `ranking.test.ts`.
 */
import type { ForecastResult, Money, OpportunityStage } from "@/contracts";
import { toMinor } from "@/contracts";

export type ForecastStage = "prospect" | "committed";
export type RankingKey = "contributionExpected" | "contributionP50";

/** Archived opportunities are not forecast; they are history with a reason. */
export const forecastStageOf = (stage: OpportunityStage): ForecastStage | null =>
  stage === "archived" ? null : stage;

export function rankingKeyFor(stage: ForecastStage): RankingKey {
  return stage === "prospect" ? "contributionExpected" : "contributionP50";
}

export function rankingLabelFor(stage: ForecastStage): string {
  return stage === "prospect"
    ? "Expected 12-month contribution"
    : "P50 12-month contribution";
}

export function rankingValueOf(result: ForecastResult, stage: ForecastStage): Money {
  return stage === "prospect" ? result.contributionExpected : result.contributionP50;
}

/**
 * The sentence the list page prints above the table. It is one short line
 * because a reader who notices two ranking keys and is not told why will assume
 * it is a bug — and be right to.
 */
export const MIXED_RANKING_NOTE =
  "Prospects rank by EXPECTED contribution and committed editions by P50 — deliberately " +
  "different keys. Below a 0.5 rights-close probability a prospect's median collapses to " +
  "minus its diligence cost, identically for every prospect, so P50 cannot rank them.";

export const TRIAD_NOTE =
  "Three separate numbers, never blended: contribution, probability of loss, and P90 peak " +
  "working capital. A median is not risk-adjusted, so there is no risk-adjusted P50 here.";

/**
 * Ordering only. Money is compared as `bigint` minor units; the number this
 * returns is a comparator result, never a displayed value.
 */
export function compareMoneyDesc(a: Money | null, b: Money | null): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  const x = toMinor(a);
  const y = toMinor(b);
  return x < y ? 1 : x > y ? -1 : 0;
}

/**
 * A sortable scalar for a client-side table.
 *
 * GEOMETRY-CLASS CONVERSION, exactly like `minorToNumber`: it exists so a
 * column can be ordered in the browser. It is never rendered, never summed, and
 * never round-tripped back into a `Money`.
 */
export function sortValueOfMoney(m: Money | null): number | null {
  if (m === null) return null;
  const n = Number(toMinor(m));
  return Number.isFinite(n) ? n : null;
}

/** Stage ordering for the default view: committed work first, then prospects. */
export const STAGE_ORDER: Readonly<Record<OpportunityStage, number>> = {
  committed: 0,
  prospect: 1,
  archived: 2,
};

export const STAGE_LABEL_TEXT: Readonly<Record<OpportunityStage, string>> = {
  committed: "Committed",
  prospect: "Prospect",
  archived: "Archived",
};

export interface RankableRow {
  readonly stage: OpportunityStage;
  readonly rankingValue: Money | null;
}

/**
 * The default order of the desk: committed before prospect before archived,
 * each block ordered by ITS OWN ranking key, unpriced rows last within a block.
 * Sorting across the two blocks on one column would be comparing an expected
 * value with a median, which is why the blocks never interleave here.
 */
export function defaultOrder<Row extends RankableRow>(rows: readonly Row[]): readonly Row[] {
  return [...rows].sort((a, b) => {
    const byStage = STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
    if (byStage !== 0) return byStage;
    return compareMoneyDesc(a.rankingValue, b.rankingValue);
  });
}
