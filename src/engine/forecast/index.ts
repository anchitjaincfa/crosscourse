/**
 * `runForecast` — the forecast engine's only entry point.
 *
 * Reporting discipline, restated because it is the whole point of this module:
 *
 *  - THREE SEPARATE NUMBERS, NEVER BLENDED: P50 contribution, probability of
 *    loss, and P90 peak working capital. There is no "risk-adjusted P50" here
 *    and none may be added: a median is not risk-adjusted, and inventing one
 *    hides exactly the two numbers an operator needs to see beside it.
 *
 *  - PROSPECTS RANK BY `contributionExpected`; COMMITTED EDITIONS BY
 *    `contributionP50`. With a rights-close probability q < 0.5, more than half
 *    of a prospect's draws end at exactly -D, so its median IS -D — the same
 *    number for every prospect in the pipeline, and the ranking degenerates to
 *    "whoever has the cheapest diligence". The expected value still separates
 *    them because it integrates the closed tail. Committed editions have q = 1,
 *    so the median is well behaved and is the honest central estimate.
 *
 *  - EVIDENCE WIDENS INTERVALS, per input, acyclically. `widestInputGrade` is
 *    reported to EXPLAIN the width and never enters a calculation.
 *
 *  - SENSITIVITY IS A DETERMINISTIC ONE-AT-A-TIME TORNADO. Everything is held at
 *    its central value, one input is moved to its graded low and high, and the
 *    contribution swing is recorded. No permutation importance, no pilot
 *    simulation: both make the bar depend on the sample rather than the input.
 */
import type {
  EvidenceGrade,
  ForecastRequest,
  ForecastResult,
  ISODate,
  MonthlyProjection,
  Money,
  SensitivityBar,
  UncertainInput,
} from "@/contracts";
import { isoDate, money } from "@/contracts";
import { breakEvenIndex, floorDiv, percentile } from "./cash";
import { inputGradeMap, sensitivityBounds, widestInputGrade } from "./evidence";
import type { ForecastPorts } from "./ports";
import { createRng } from "./rng";
import {
  buildContext,
  centralParams,
  createWorkspace,
  deterministicContribution,
  drawParams,
  HORIZON_MONTHS,
  simulateDraw,
  isoFromDay,
  monthBoundaries,
  type SimContext,
} from "./simulate";

export * from "./cash";
export * from "./distributions";
export * from "./evidence";
export * from "./ports";
export * from "./rng";
export * from "./simulate";
export * from "./snapshot";

export function runForecast(request: ForecastRequest, ports: ForecastPorts): ForecastResult {
  const ctx = buildContext(request, ports);
  const ws = createWorkspace(ctx);
  const rng = createRng(request.seed);
  const draws = Math.max(1, Math.floor(request.draws));
  const cur = ctx.currency;

  const contributions = new BigInt64Array(draws);
  const closedContributions = new BigInt64Array(draws);
  const closedPwc = new BigInt64Array(draws);
  let closedCount = 0;
  let lossCount = 0;
  let total = 0n;

  for (let d = 0; d < draws; d += 1) {
    const params = drawParams(rng, ctx.inputs, ctx.maxSlipDays);
    // `collectPaths` is always true: the draw short-circuits before any path
    // collection when rights do not close, which is precisely what makes the
    // monthly projection, PWC and break-even conditional on close.
    const res = simulateDraw(ctx, params, rng, ws, true);
    contributions[d] = res.contribution;
    total += res.contribution;
    if (res.contribution < 0n) lossCount += 1;
    if (res.closed) {
      closedContributions[closedCount] = res.contribution;
      // PWC IS CONDITIONAL ON CLOSE at prospect stage. A no-close draw spends
      // only diligence, so including those draws drags the percentile toward a
      // number no operator will ever have to fund.
      closedPwc[closedCount] = res.peakWorkingCapital;
      closedCount += 1;
    }
  }

  const sortedAll = BigInt64Array.from(contributions).sort();
  const sortedClosed = closedContributions.slice(0, closedCount).sort();
  const sortedPwc = closedPwc.slice(0, closedCount).sort();

  const monthly = buildMonthly(ctx, ws, closedCount, cur);
  const breakEvenMonth = computeBreakEvenMonth(ctx, ws, closedCount, request.asOf);

  const inputs: readonly UncertainInput[] = request.assumptionSet.inputs;
  const result: ForecastResult = {
    stage: request.stage,
    draws,
    seed: rng.seed,
    contributionP10: money(percentile(sortedAll, 0.1), cur),
    contributionP50: money(percentile(sortedAll, 0.5), cur),
    contributionP90: money(percentile(sortedAll, 0.9), cur),
    contributionExpected: money(floorDiv(total, BigInt(draws)), cur),
    ...(request.stage === "prospect"
      ? { contributionP50ConditionalOnClose: money(percentile(sortedClosed, 0.5), cur) }
      : {}),
    lossProbabilityPpm: Math.round((lossCount / draws) * 1_000_000),
    peakWorkingCapitalP90: money(percentile(sortedPwc, 0.9), cur),
    ...(breakEvenMonth === undefined ? {} : { breakEvenMonth }),
    monthly,
    sensitivity: tornado(ctx, inputs, cur),
    widestInputGrade: widestInputGrade(inputs),
    inputGrades: inputGradeMap(inputs) as Readonly<Record<string, EvidenceGrade>>,
  };
  return result;
}

/* --------------------------------------------------------------- internals */

function buildMonthly(
  ctx: SimContext,
  ws: ReturnType<typeof createWorkspace>,
  closedCount: number,
  currency: string,
): MonthlyProjection[] {
  const n = BigInt(Math.max(1, closedCount));
  const fn = Math.max(1, closedCount);
  const out: MonthlyProjection[] = [];
  let cumulative = 0n;
  for (let m = 0; m < HORIZON_MONTHS; m += 1) {
    const cashIn = floorDiv(ws.monthIn[m] ?? 0n, n);
    const cashOut = floorDiv(ws.monthOut[m] ?? 0n, n);
    cumulative += cashIn - cashOut;
    out.push({
      monthIndex: m,
      month: isoDate(isoFromDay(ctx.monthStart[m] ?? ctx.asOfDay)),
      paidOrders: round2((ws.monthPaid[m] ?? 0) / fn),
      ownedOrders: round2((ws.monthOwned[m] ?? 0) / fn),
      refunds: round2((ws.monthRefunds[m] ?? 0) / fn),
      chargebacks: round2((ws.monthChargebacks[m] ?? 0) / fn),
      operatorReceipts: money(floorDiv(ws.monthReceipts[m] ?? 0n, n), currency),
      cashIn: money(cashIn, currency),
      cashOut: money(cashOut, currency),
      cumulativeCash: money(cumulative, currency),
    });
  }
  return out;
}

const round2 = (v: number): number => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

/**
 * Break-even from the MEAN daily cash path, using the last-recovery rule: the
 * first day after which cumulative cash never goes negative again. A temporary
 * crossing in month 3 followed by a dip in month 5 is not break-even.
 */
function computeBreakEvenMonth(
  ctx: SimContext,
  ws: ReturnType<typeof createWorkspace>,
  closedCount: number,
  asOf: ISODate,
): number | undefined {
  if (closedCount === 0) return undefined;
  const n = BigInt(closedCount);
  const cumulative = new BigInt64Array(ctx.tailLen);
  let k = 0n;
  for (let i = 0; i < ctx.tailLen; i += 1) {
    k += floorDiv(ws.meanFlow[i] ?? 0n, n);
    cumulative[i] = k;
  }
  const dayIndex = breakEvenIndex(cumulative);
  if (dayIndex === undefined) return undefined;
  const months = Math.ceil(ctx.tailLen / 28) + 2;
  const bounds = monthBoundaries(asOf, months);
  const day = ctx.asOfDay + dayIndex;
  for (let m = 0; m < months; m += 1) {
    const start = bounds[m] ?? ctx.asOfDay;
    const end = bounds[m + 1] ?? Number.MAX_SAFE_INTEGER;
    if (day >= start && day < end) return m;
  }
  return months;
}

/** Deterministic one-at-a-time tornado, ordered by absolute swing. */
function tornado(ctx: SimContext, inputs: readonly UncertainInput[], currency: string): SensitivityBar[] {
  const bars: SensitivityBar[] = [];
  for (const input of inputs) {
    if (input.kind === "fixed") continue;
    const bounds = sensitivityBounds(input);
    const low = deterministicContribution(ctx, centralParams(ctx.inputs, ctx.maxSlipDays, { id: input.id, value: bounds.low }));
    const high = deterministicContribution(ctx, centralParams(ctx.inputs, ctx.maxSlipDays, { id: input.id, value: bounds.high }));
    const swing = low > high ? low - high : high - low;
    bars.push({
      inputId: input.id,
      label: input.label,
      grade: input.grade,
      lowContribution: money(low, currency),
      highContribution: money(high, currency),
      swing: money(swing, currency),
    });
  }
  bars.sort((a, b) => cmpMinorDesc(a.swing, b.swing));
  return bars;
}

const cmpMinorDesc = (a: Money, b: Money): number => {
  const x = BigInt(a.minor);
  const y = BigInt(b.minor);
  return x < y ? 1 : x > y ? -1 : 0;
};
