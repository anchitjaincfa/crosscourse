/**
 * The Monte Carlo.
 *
 * Every rule below was a corrected error in an earlier draft. They are not
 * stylistic choices; each one changes the answer.
 *
 * 1. EDITION-LEVEL PARAMETERS ARE DRAWN ONCE PER DRAW, NOT PER MONTH. Price,
 *    baseline CAC, conversion, refund rate and chargeback rate describe the
 *    edition, not the month. Re-sampling them monthly averages twelve
 *    independent errors into near-certainty and falsely diversifies the
 *    uncertainty the forecast exists to show.
 * 2. THERE IS NO AR(1) OR MONTHLY SHOCK PROCESS. It was explicitly removed as
 *    unspecified ceremony. Do not add one back.
 * 3. PAID AND OWNED FUNNELS ARE DISJOINT PARTITIONS. CAC and conversion are
 *    never both sampled for the same funnel.
 *      paid  : paidOrders  ~ Poisson(spend / CAC)      -- stochastic, not floor()
 *      owned : ownedOrders ~ Binomial(ownedVisits, conversion)
 *    floor(spend / CAC) biases orders downward every single month.
 * 4. REFUNDS ARE COHORT-AND-LAG BASED, not same-month netting. A sale cohort
 *    emits refund events at sampled lags inside the rule's refund window.
 *    Contribution charges the refund to the ORIGINATING cohort; cash reverses on
 *    the actual refund date. Netting them in the sale month makes a launch look
 *    self-funding when it is not.
 * 5. REFUND AND CHARGEBACK ARE COMPETING RISKS. Chargebacks are sampled only
 *    among orders that were NOT refunded, with their own lag and dispute fee.
 *    Sampling both from all orders double-counts the same lost sale.
 * 6. MONTH INDEXING. The contribution horizon is frozen at [asOf, asOf + 12
 *    months). Schedule slip moves the LAUNCH date; every event is timestamped
 *    and then bucketed. The CASH simulation runs PAST the horizon, through the
 *    longest refund / chargeback / reserve tail, because a refund landing in
 *    month 14 is still real cash.
 * 7. STAGE SEMANTICS. At `prospect`, close ~ Bernoulli(q) and diligence D is
 *    incurred either way. At `committed`, close = 1 and D MUST be zero, because
 *    it is sunk. A committed request with a non-zero diligence cost throws.
 * 8. RESERVES RECLASSIFY CASH. They are outflow-then-inflow in the cash series
 *    and they never touch contribution.
 */
import type { ForecastRequest, ISOInstant, UncertainInput } from "@/contracts";
import { isoDate, money, require_, toMinor } from "@/contracts";
import { applyPpm, floorDiv } from "./cash";
import { beta, binomial, categorical, lognormal, pert, poisson } from "./distributions";
import { centralValue, gradedLognormal, gradedPert, kappaFor } from "./evidence";
import type { ForecastPorts } from "./ports";
import { DEFAULT_CHARGEBACK_WINDOW_DAYS, DEFAULT_DISPUTE_FEE_MINOR } from "./ports";
import type { Rng } from "./rng";

/* ------------------------------------------------------------------- ids */

/**
 * The assumption-set input ids the simulation looks for. These are engine
 * vocabulary, not domain vocabulary: `@/contracts` deliberately types
 * `UncertainInput` by SHAPE and leaves the roles to the consumer, so declaring
 * them here does not redefine anything owned by contracts.
 *
 * Any id absent from the assumption set falls back to the documented default in
 * `resolveInputs` below.
 */
export const FORECAST_INPUT_IDS = {
  price: "price",
  cac: "cac",
  conversion: "conversion",
  refundRate: "refund_rate",
  chargebackRate: "chargeback_rate",
  closeProbability: "close_probability",
  scheduleSlipDays: "schedule_slip_days",
} as const;

/** Refund and chargeback lags are discretised into this many buckets. */
export const LAG_BUCKETS = 6;
/** Slip is clamped into [0, this] so the cash tail has a finite, fixed length. */
export const MAX_SLIP_DAYS = 365;
export const HORIZON_MONTHS = 12;

/* -------------------------------------------------------------- calendar */

const MS_PER_DAY = 86_400_000;

export function dayNumber(iso: string): number {
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return Math.floor(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function isoFromDay(day: number): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Month boundaries as day numbers: [asOf, +1mo, ..., +12mo]. */
export function monthBoundaries(asOf: string, months: number): number[] {
  const y = Number(asOf.slice(0, 4));
  const m = Number(asOf.slice(5, 7));
  const d = Number(asOf.slice(8, 10));
  const out: number[] = [];
  for (let i = 0; i <= months; i += 1) {
    const target = new Date(Date.UTC(y, m - 1 + i, 1));
    const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    out.push(Math.floor(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(d, lastDay)) / MS_PER_DAY));
  }
  return out;
}

/* ------------------------------------------------------- input resolution */

export interface ResolvedInputs {
  readonly price: UncertainInput;
  readonly cac: UncertainInput;
  readonly conversion: UncertainInput;
  readonly refundRate: UncertainInput;
  readonly chargebackRate: UncertainInput;
  readonly closeProbability: UncertainInput;
  readonly scheduleSlipDays: UncertainInput;
  /** Every input in the assumption set, in declaration order (tornado order). */
  readonly all: readonly UncertainInput[];
}

const fixedInput = (id: string, label: string, value: number): UncertainInput => ({
  id,
  label,
  kind: "fixed",
  value,
  grade: "D",
  provenance: { kind: "default", sourceAsOf: isoDate("1970-01-01") },
});

export function resolveInputs(request: ForecastRequest): ResolvedInputs {
  const byId = new Map<string, UncertainInput>();
  for (const i of request.assumptionSet.inputs) byId.set(i.id, i);
  const pick = (id: string, label: string, fallback: number): UncertainInput =>
    byId.get(id) ?? fixedInput(id, label, fallback);

  const listPrice = Number(toMinor(request.funnel.listPrice));
  return {
    price: pick(FORECAST_INPUT_IDS.price, "Realized price", listPrice),
    cac: pick(FORECAST_INPUT_IDS.cac, "Blended paid CAC", 0),
    conversion: pick(FORECAST_INPUT_IDS.conversion, "Owned-funnel conversion", 0),
    refundRate: pick(FORECAST_INPUT_IDS.refundRate, "Refund rate", 0),
    chargebackRate: pick(FORECAST_INPUT_IDS.chargebackRate, "Chargeback rate", 0),
    closeProbability: pick(FORECAST_INPUT_IDS.closeProbability, "Rights close probability", 1),
    scheduleSlipDays: pick(FORECAST_INPUT_IDS.scheduleSlipDays, "Schedule slip (days)", 0),
    all: request.assumptionSet.inputs,
  };
}

/** Sample one input. Width comes from that input's OWN grade, and nothing else. */
export function sampleInput(rng: Rng, input: UncertainInput): number {
  switch (input.kind) {
    case "rate":
      return beta(rng, input.mean, kappaFor(input.grade));
    case "pert": {
      const b = gradedPert(input.low, input.mode, input.high, input.grade, input.domain);
      return pert(rng, b.low, b.mode, b.high);
    }
    case "lognormal": {
      const g = gradedLognormal(input.p50, input.p90, input.grade);
      return lognormal(rng, g.p50, g.p90);
    }
    case "categorical":
      return categorical(rng, input.options);
    case "fixed":
      return input.value;
  }
}

/** The value used when everything is held at its centre (tornado base case). */
export const centreOf = centralValue;

/* ------------------------------------------------------------- parameters */

/** Edition-level parameters. Drawn ONCE per simulation draw. */
export interface DrawParams {
  /** Realized gross price, minor units. */
  readonly priceMinor: bigint;
  /** Blended paid CAC, minor units. Zero means "no paid funnel". */
  readonly cacMinor: bigint;
  readonly conversion: number;
  readonly refundRate: number;
  readonly chargebackRate: number;
  readonly closeProbability: number;
  readonly slipDays: number;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0);
const toMinorInt = (v: number): bigint =>
  BigInt(Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);

function paramsFrom(values: {
  price: number;
  cac: number;
  conversion: number;
  refundRate: number;
  chargebackRate: number;
  closeProbability: number;
  slipDays: number;
}, maxSlip: number): DrawParams {
  return {
    priceMinor: toMinorInt(values.price),
    cacMinor: toMinorInt(values.cac),
    conversion: clamp01(values.conversion),
    refundRate: clamp01(values.refundRate),
    chargebackRate: clamp01(values.chargebackRate),
    closeProbability: clamp01(values.closeProbability),
    slipDays: Math.min(Math.max(Math.round(Number.isFinite(values.slipDays) ? values.slipDays : 0), 0), maxSlip),
  };
}

export function drawParams(rng: Rng, inputs: ResolvedInputs, maxSlip: number): DrawParams {
  return paramsFrom(
    {
      price: sampleInput(rng, inputs.price),
      cac: sampleInput(rng, inputs.cac),
      conversion: sampleInput(rng, inputs.conversion),
      refundRate: sampleInput(rng, inputs.refundRate),
      chargebackRate: sampleInput(rng, inputs.chargebackRate),
      closeProbability: sampleInput(rng, inputs.closeProbability),
      slipDays: sampleInput(rng, inputs.scheduleSlipDays),
    },
    maxSlip,
  );
}

export function centralParams(inputs: ResolvedInputs, maxSlip: number, override?: { id: string; value: number }): DrawParams {
  const v = (input: UncertainInput): number =>
    override && override.id === input.id ? override.value : centreOf(input);
  return paramsFrom(
    {
      price: v(inputs.price),
      cac: v(inputs.cac),
      conversion: v(inputs.conversion),
      refundRate: v(inputs.refundRate),
      chargebackRate: v(inputs.chargebackRate),
      closeProbability: v(inputs.closeProbability),
      slipDays: v(inputs.scheduleSlipDays),
    },
    maxSlip,
  );
}

/* ----------------------------------------------------------------- context */

export interface SimContext {
  readonly currency: string;
  readonly stage: "prospect" | "committed";
  readonly asOfDay: number;
  readonly monthStart: readonly number[];
  readonly horizonEndDay: number;
  readonly tailLen: number;
  readonly maxSlipDays: number;
  /** Costs, all bigint minor units. */
  readonly diligence: bigint;
  readonly minimumGuarantee: bigint;
  readonly setup: bigint;
  readonly production: bigint;
  readonly monthlySpend: bigint;
  readonly supportPerLearner: bigint;
  readonly monthlyOps: bigint;
  readonly monthlyRefresh: bigint;
  readonly monthlyOwnedVisits: number;
  /** Rule-derived timing. */
  readonly refundWindowDays: number;
  readonly chargebackWindowDays: number;
  readonly settlementLagDays: number;
  readonly reserveRatePpm: number;
  readonly reserveHoldDays: number;
  readonly disputeFee: bigint;
  /** Operator receipt for one sale at this gross. Injected settlement port. */
  readonly receiptFor: (priceMinor: bigint) => bigint;
  readonly inputs: ResolvedInputs;
}

/**
 * Production cost, per the frozen formula:
 *   C_prod = sum_j quantity_j * unitRate_j + qaHours * qaHourlyRate + assetReplacement
 * Fractional quantities and QA hours are carried at milli-unit precision and
 * floored, so the result is always an exact integer number of minor units.
 */
export function productionCost(costs: ForecastRequest["costs"]): bigint {
  let total = 0n;
  for (const line of costs.productionLines) {
    const milli = BigInt(Math.round((Number.isFinite(line.quantity) ? line.quantity : 0) * 1000));
    total += floorDiv(milli * toMinor(line.unitRate), 1000n);
  }
  const qaMilli = BigInt(Math.round((Number.isFinite(costs.qaHours) ? costs.qaHours : 0) * 1000));
  total += floorDiv(qaMilli * toMinor(costs.qaHourlyRate), 1000n);
  total += toMinor(costs.assetReplacement);
  return total;
}

export function buildContext(request: ForecastRequest, ports: ForecastPorts): SimContext {
  const { costs, funnel } = request;
  const diligence = toMinor(costs.diligence);

  // STAGE SEMANTICS. Diligence is sunk once rights are secured. A committed
  // forecast that still charges it double-counts a cost the operator already
  // paid, and would make every committed edition look worse than it is.
  require_(
    request.stage !== "committed" || diligence === 0n,
    "a committed forecast must carry zero diligence cost: it is sunk",
  );
  require_(request.draws > 0, "draws must be positive");

  const rule = ports.settlement.rule;
  const chargeback = ports.chargeback;
  const currency = funnel.listPrice.currency;
  const asOfDay = dayNumber(request.asOf);
  const monthStart = monthBoundaries(request.asOf, HORIZON_MONTHS);
  const horizonEndDay = monthStart[HORIZON_MONTHS] ?? asOfDay;

  const refundWindowDays = Math.max(0, Math.floor(rule.refundWindowDays));
  const chargebackWindowDays = Math.max(
    0,
    Math.floor(chargeback?.chargebackWindowDays ?? DEFAULT_CHARGEBACK_WINDOW_DAYS),
  );
  const settlementLagDays = Math.max(0, Math.floor(rule.settlementLagDays));
  const reserveHoldDays = Math.max(0, Math.floor(rule.reserveHoldDays));

  const inputs = resolveInputs(request);
  const maxSlipDays = Math.min(
    MAX_SLIP_DAYS,
    Math.max(0, Math.ceil(Math.max(centreOf(inputs.scheduleSlipDays), slipUpperBound(inputs.scheduleSlipDays)))),
  );

  // The cash simulation must outrun the contribution horizon by the longest
  // possible tail: slip, then the settlement lag plus the reserve hold, or the
  // refund / chargeback window, whichever is longest.
  const tail = Math.max(refundWindowDays, chargebackWindowDays, settlementLagDays + reserveHoldDays);
  const tailLen = horizonEndDay - asOfDay + maxSlipDays + tail + 2;

  const operatorPartyId = ports.settlement.operatorPartyId;
  const receiptCache = new Map<string, bigint>();
  const occurredAt = `${request.asOf}T00:00:00.000Z` as ISOInstant;
  const receiptFor = (priceMinor: bigint): bigint => {
    const key = priceMinor.toString();
    const hit = receiptCache.get(key);
    if (hit !== undefined) return hit;
    const quote = ports.settlement.quote(money(priceMinor, currency), occurredAt);
    let receipt = 0n;
    for (const line of quote.lines) {
      if (line.partyId === operatorPartyId) receipt += toMinor(line.amount);
    }
    receiptCache.set(key, receipt);
    return receipt;
  };

  return {
    currency,
    stage: request.stage,
    asOfDay,
    monthStart,
    horizonEndDay,
    tailLen,
    maxSlipDays,
    diligence,
    minimumGuarantee: toMinor(costs.minimumGuarantee),
    setup: toMinor(costs.setup),
    production: productionCost(costs),
    monthlySpend: toMinor(costs.monthlyMarketingSpend),
    supportPerLearner: toMinor(costs.supportCostPerLearner),
    monthlyOps: toMinor(costs.monthlyOps),
    monthlyRefresh: toMinor(costs.monthlyRefresh),
    monthlyOwnedVisits: Math.max(0, Math.floor(funnel.monthlyOwnedVisits)),
    refundWindowDays,
    chargebackWindowDays,
    settlementLagDays,
    reserveRatePpm: Math.max(0, Math.round(rule.reserveRatePpm)),
    reserveHoldDays,
    disputeFee: chargeback ? toMinor(chargeback.disputeFee) : DEFAULT_DISPUTE_FEE_MINOR,
    receiptFor,
    inputs,
  };
}

function slipUpperBound(input: UncertainInput): number {
  switch (input.kind) {
    case "pert":
      return gradedPert(input.low, input.mode, input.high, input.grade, input.domain).high;
    case "lognormal":
      return gradedLognormal(input.p50, input.p90, input.grade).p90 * 2;
    case "categorical": {
      let hi = 0;
      for (const o of input.options) if (o.weight > 0) hi = Math.max(hi, o.value);
      return hi;
    }
    case "rate":
      return input.mean;
    case "fixed":
      return input.value;
  }
}

/* --------------------------------------------------------------- workspace */

/**
 * Preallocated buffers. A 10,000-draw forecast must not allocate a per-draw
 * object graph: the whole simulation reuses these.
 */
export interface Workspace {
  readonly flow: BigInt64Array;
  readonly meanFlow: BigInt64Array;
  readonly monthIn: BigInt64Array;
  readonly monthOut: BigInt64Array;
  readonly monthReceipts: BigInt64Array;
  readonly monthPaid: Float64Array;
  readonly monthOwned: Float64Array;
  readonly monthRefunds: Float64Array;
  readonly monthChargebacks: Float64Array;
  readonly orders: Int32Array;
  readonly paid: Int32Array;
  readonly owned: Int32Array;
  readonly refunded: Int32Array;
  readonly chargedBack: Int32Array;
  readonly eventDay: Int32Array;
  readonly activeDays: Int32Array;
  readonly monthDays: Int32Array;
}

export function createWorkspace(ctx: SimContext): Workspace {
  return {
    flow: new BigInt64Array(ctx.tailLen),
    meanFlow: new BigInt64Array(ctx.tailLen),
    monthIn: new BigInt64Array(HORIZON_MONTHS),
    monthOut: new BigInt64Array(HORIZON_MONTHS),
    monthReceipts: new BigInt64Array(HORIZON_MONTHS),
    monthPaid: new Float64Array(HORIZON_MONTHS),
    monthOwned: new Float64Array(HORIZON_MONTHS),
    monthRefunds: new Float64Array(HORIZON_MONTHS),
    monthChargebacks: new Float64Array(HORIZON_MONTHS),
    orders: new Int32Array(HORIZON_MONTHS),
    paid: new Int32Array(HORIZON_MONTHS),
    owned: new Int32Array(HORIZON_MONTHS),
    refunded: new Int32Array(HORIZON_MONTHS),
    chargedBack: new Int32Array(HORIZON_MONTHS),
    eventDay: new Int32Array(HORIZON_MONTHS),
    activeDays: new Int32Array(HORIZON_MONTHS),
    monthDays: new Int32Array(HORIZON_MONTHS),
  };
}

/* ------------------------------------------------------------- lag buckets */

/**
 * Lag midpoints inside [1, windowDays], uniformly weighted. The lag is
 * DISCRETISED, not approximated away: every returned day is inside the
 * configured window, which is the invariant the tests assert.
 */
export function lagDays(windowDays: number, buckets = LAG_BUCKETS): number[] {
  const w = Math.max(0, Math.floor(windowDays));
  if (w <= 0) return [];
  const n = Math.min(buckets, w);
  const out: number[] = [];
  for (let b = 0; b < n; b += 1) {
    const day = Math.round(((b + 0.5) * w) / n);
    out.push(Math.min(w, Math.max(1, day)));
  }
  return out;
}

/** Exact multinomial split of `total` over `buckets` equally likely buckets. */
function splitUniform(rng: Rng, total: number, buckets: number, out: Int32Array): void {
  let remaining = total;
  for (let b = 0; b < buckets; b += 1) {
    if (remaining <= 0) {
      out[b] = 0;
      continue;
    }
    const k = b === buckets - 1 ? remaining : binomial(rng, remaining, 1 / (buckets - b));
    out[b] = k;
    remaining -= k;
  }
}

/* ------------------------------------------------------------ the draw */

export interface DrawResult {
  /** Contribution over the frozen 12-month horizon, minor units. */
  readonly contribution: bigint;
  /** Peak working capital for this draw, minor units. */
  readonly peakWorkingCapital: bigint;
  /** Whether rights closed on this draw (always true when committed). */
  readonly closed: boolean;
}

const lagBuf = { refund: new Int32Array(LAG_BUCKETS), charge: new Int32Array(LAG_BUCKETS) };

export function simulateDraw(
  ctx: SimContext,
  params: DrawParams,
  rng: Rng,
  ws: Workspace,
  collectPaths: boolean,
): DrawResult {
  const flow = ws.flow;
  flow.fill(0n);

  const add = (day: number, amount: bigint): void => {
    if (amount === 0n) return;
    const i = Math.min(ctx.tailLen - 1, Math.max(0, day - ctx.asOfDay));
    flow[i] = (flow[i] ?? 0n) + amount;
  };

  // Diligence is incurred at asOf whether or not the deal closes.
  add(ctx.asOfDay, -ctx.diligence);

  const closed = ctx.stage === "committed" ? true : rng.next() < params.closeProbability;
  if (!closed) {
    // No close: only diligence was spent. Nothing else happens, ever.
    const pwc = ctx.diligence > 0n ? ctx.diligence : 0n;
    return { contribution: -ctx.diligence, peakWorkingCapital: pwc, closed: false };
  }

  const launchDay = ctx.asOfDay + params.slipDays;
  const receipt = ctx.receiptFor(params.priceMinor);
  const refundLags = lagDays(ctx.refundWindowDays);
  const chargeLags = lagDays(ctx.chargebackWindowDays);

  // Up-front, close-contingent spend, all at the launch date.
  add(launchDay, -(ctx.minimumGuarantee + ctx.setup + ctx.production));

  let grossReceipts = 0n;
  let variableCosts = 0n;

  for (let m = 0; m < HORIZON_MONTHS; m += 1) {
    const start = ctx.monthStart[m] ?? ctx.asOfDay;
    const end = ctx.monthStart[m + 1] ?? ctx.horizonEndDay;
    const monthDays = Math.max(1, end - start);
    const from = Math.max(start, launchDay);
    const activeDays = Math.max(0, end - from);
    ws.monthDays[m] = monthDays;
    ws.activeDays[m] = activeDays;
    ws.eventDay[m] = from;

    if (activeDays === 0) {
      ws.paid[m] = 0;
      ws.owned[m] = 0;
      ws.orders[m] = 0;
      ws.refunded[m] = 0;
      ws.chargedBack[m] = 0;
      continue;
    }

    const share = BigInt(activeDays);
    const whole = BigInt(monthDays);
    const spend = floorDiv(ctx.monthlySpend * share, whole);
    const ops = floorDiv(ctx.monthlyOps * share, whole);
    const refresh = floorDiv(ctx.monthlyRefresh * share, whole);

    // PAID AND OWNED ARE DISJOINT PARTITIONS.
    const paidOrders =
      params.cacMinor > 0n && spend > 0n ? poisson(rng, Number(spend) / Number(params.cacMinor)) : 0;
    const visits = Math.floor((ctx.monthlyOwnedVisits * activeDays) / monthDays);
    const ownedOrders = binomial(rng, visits, params.conversion);
    const orders = paidOrders + ownedOrders;

    // COMPETING RISKS: chargebacks are drawn from the non-refunded survivors.
    const refunds = binomial(rng, orders, params.refundRate);
    const survivors = orders - refunds;
    const chargebacks = binomial(rng, survivors, params.chargebackRate);

    ws.paid[m] = paidOrders;
    ws.owned[m] = ownedOrders;
    ws.orders[m] = orders;
    ws.refunded[m] = refunds;
    ws.chargedBack[m] = chargebacks;

    // Contribution: the refund and the chargeback are charged to the cohort
    // that originated them, even when the cash reverses after the horizon.
    const net = BigInt(orders - refunds - chargebacks);
    const cohortReceipts = receipt * net - ctx.disputeFee * BigInt(chargebacks);
    grossReceipts += cohortReceipts;
    variableCosts += spend + ops + refresh + ctx.supportPerLearner * BigInt(orders);

    // ---- cash
    const day = from;
    add(day, -(spend + ops + refresh + ctx.supportPerLearner * BigInt(orders)));

    const settledDay = day + ctx.settlementLagDays;
    const settled = receipt * BigInt(orders);
    add(settledDay, settled);
    // RESERVE: a reclassification, out on the hold date and back on release.
    const reserve = applyPpm(settled, ctx.reserveRatePpm);
    if (reserve > 0n) {
      add(settledDay, -reserve);
      add(settledDay + ctx.reserveHoldDays, reserve);
    }

    if (refunds > 0 && refundLags.length > 0) {
      splitUniform(rng, refunds, refundLags.length, lagBuf.refund);
      for (let b = 0; b < refundLags.length; b += 1) {
        const n = lagBuf.refund[b] ?? 0;
        if (n > 0) add(day + (refundLags[b] ?? 1), -(receipt * BigInt(n)));
      }
    }
    if (chargebacks > 0 && chargeLags.length > 0) {
      splitUniform(rng, chargebacks, chargeLags.length, lagBuf.charge);
      for (let b = 0; b < chargeLags.length; b += 1) {
        const n = lagBuf.charge[b] ?? 0;
        if (n > 0) add(day + (chargeLags[b] ?? 1), -((receipt + ctx.disputeFee) * BigInt(n)));
      }
    }
  }

  const contribution =
    -ctx.diligence +
    (grossReceipts - ctx.minimumGuarantee - ctx.production - ctx.setup - variableCosts);

  // Cumulative cash, peak working capital and the monthly buckets in ONE pass
  // over the day series. A second pass would cost another ~365 bigint reads per
  // draw, which at 10,000 draws is the difference between fast and not.
  const horizonDays = ctx.horizonEndDay - ctx.asOfDay;
  let k = 0n;
  let lowest = 0n;
  let m = 0;
  let monthEnd = (ctx.monthStart[1] ?? ctx.horizonEndDay) - ctx.asOfDay;
  for (let i = 0; i < ctx.tailLen; i += 1) {
    const cf = flow[i] ?? 0n;
    k += cf;
    if (k < lowest) lowest = k;
    if (!collectPaths) continue;
    ws.meanFlow[i] = (ws.meanFlow[i] ?? 0n) + cf;
    if (i >= horizonDays) continue;
    while (i >= monthEnd && m < HORIZON_MONTHS - 1) {
      m += 1;
      monthEnd = (ctx.monthStart[m + 1] ?? ctx.horizonEndDay) - ctx.asOfDay;
    }
    if (cf > 0n) ws.monthIn[m] = (ws.monthIn[m] ?? 0n) + cf;
    else if (cf < 0n) ws.monthOut[m] = (ws.monthOut[m] ?? 0n) - cf;
  }

  if (collectPaths) {
    for (let j = 0; j < HORIZON_MONTHS; j += 1) {
      ws.monthPaid[j] = (ws.monthPaid[j] ?? 0) + (ws.paid[j] ?? 0);
      ws.monthOwned[j] = (ws.monthOwned[j] ?? 0) + (ws.owned[j] ?? 0);
      ws.monthRefunds[j] = (ws.monthRefunds[j] ?? 0) + (ws.refunded[j] ?? 0);
      ws.monthChargebacks[j] = (ws.monthChargebacks[j] ?? 0) + (ws.chargedBack[j] ?? 0);
      const o = ws.orders[j] ?? 0;
      const r = ws.refunded[j] ?? 0;
      const c = ws.chargedBack[j] ?? 0;
      ws.monthReceipts[j] =
        (ws.monthReceipts[j] ?? 0n) + receipt * BigInt(o - r - c) - ctx.disputeFee * BigInt(c);
    }
  }

  return { contribution, peakWorkingCapital: lowest < 0n ? -lowest : 0n, closed: true };
}

/* -------------------------------------------------- deterministic evaluation */

/**
 * One-at-a-time tornado evaluation: no RNG at all, every parameter at its
 * central value except the one being moved. Expected counts replace sampled
 * ones. This is a DETERMINISTIC tornado on purpose — permutation importance and
 * pilot simulations were both rejected: they make the bar depend on the sample.
 */
export function deterministicContribution(ctx: SimContext, params: DrawParams): bigint {
  const receipt = ctx.receiptFor(params.priceMinor);
  const launchDay = ctx.asOfDay + params.slipDays;
  let grossReceipts = 0n;
  let variableCosts = 0n;
  let anyActive = false;

  for (let m = 0; m < HORIZON_MONTHS; m += 1) {
    const start = ctx.monthStart[m] ?? ctx.asOfDay;
    const end = ctx.monthStart[m + 1] ?? ctx.horizonEndDay;
    const monthDays = Math.max(1, end - start);
    const activeDays = Math.max(0, end - Math.max(start, launchDay));
    if (activeDays === 0) continue;
    anyActive = true;

    const share = BigInt(activeDays);
    const whole = BigInt(monthDays);
    const spend = floorDiv(ctx.monthlySpend * share, whole);
    const ops = floorDiv(ctx.monthlyOps * share, whole);
    const refresh = floorDiv(ctx.monthlyRefresh * share, whole);

    const paidOrders = params.cacMinor > 0n && spend > 0n ? Number(spend) / Number(params.cacMinor) : 0;
    const visits = Math.floor((ctx.monthlyOwnedVisits * activeDays) / monthDays);
    const ownedOrders = visits * params.conversion;
    const orders = paidOrders + ownedOrders;
    const refunds = orders * params.refundRate;
    const chargebacks = (orders - refunds) * params.chargebackRate;
    const net = orders - refunds - chargebacks;

    grossReceipts += scaleByCount(receipt, net) - scaleByCount(ctx.disputeFee, chargebacks);
    variableCosts += spend + ops + refresh + scaleByCount(ctx.supportPerLearner, orders);
  }

  const bracket = anyActive
    ? grossReceipts - ctx.minimumGuarantee - ctx.production - ctx.setup - variableCosts
    : -(ctx.minimumGuarantee + ctx.production + ctx.setup);
  const qPpm = Math.round(params.closeProbability * 1_000_000);
  return -ctx.diligence + applyPpm(bracket, qPpm);
}

/**
 * Multiply a minor-unit amount by a fractional count. Only the deterministic
 * tornado uses this; the stochastic path multiplies by integer counts and stays
 * exact. Number() is safe here: minor-unit amounts in this demo are far inside
 * the 2^53 safe range, and the result is rounded back to an integer.
 */
function scaleByCount(amount: bigint, count: number): bigint {
  if (amount === 0n || !Number.isFinite(count) || count === 0) return 0n;
  return BigInt(Math.round(Number(amount) * count));
}
