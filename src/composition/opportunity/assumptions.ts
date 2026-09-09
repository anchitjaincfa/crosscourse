/**
 * THE ASSUMPTION-SET SEAM — corpus vocabulary onto engine input roles.
 *
 * This module exists because of a real, silent, value-level mismatch between
 * two Wave-1 branches that both compile and both pass their own tests:
 *
 *   engine `FORECAST_INPUT_IDS`      corpus `ASSUMPTION_SETS` input ids
 *   ------------------------------   ---------------------------------
 *   conversion                       local_conversion_rate
 *   price                            price_achieved      (a FRACTION of list)
 *   close_probability                rights_close_probability
 *   cac, refund_rate,                cac, refund_rate,
 *   chargeback_rate,                 chargeback_rate,
 *   schedule_slip_days               schedule_slip_days
 *                                    installment_failure_rate  (no engine role)
 *
 * `resolveInputs` falls back to a documented default for any id it cannot find,
 * so wired together UNMAPPED the forecast would have run with conversion = 0
 * (no orders, every edition a guaranteed loss) and close probability = 1 (every
 * prospect's rights close, which deletes the entire prospect/committed
 * distinction). Nothing would have thrown. This mapping is the fix, and it is
 * pure so it can be tested.
 *
 * Two transformations, both units-only, neither of them a new number:
 *
 *  1. `price_achieved` is a PERT over the realised price AS A FRACTION OF LIST;
 *     the engine wants absolute minor units. The three PERT points and the
 *     physical domain are scaled by the local list price. Grade, shape and
 *     provenance are carried through untouched, so evidence still sets width.
 *  2. At COMMITTED stage the close-probability input is REMOVED rather than
 *     rewritten. Rights are secured, so q = 1 by definition, and the engine's
 *     own documented fallback supplies exactly that. Leaving the prospect's
 *     sampled q on a committed forecast would understate every committed
 *     edition; overwriting it with a fabricated grade-A input would put a
 *     confident number in the tornado that no evidence supports.
 */
import type { AssumptionSet, EvidenceGrade, UncertainInput } from "@/contracts";
import { FORECAST_INPUT_IDS, widestInputGrade } from "@/engine/forecast";

/** Corpus input id -> the engine role it fills. Ids absent here have no role. */
export const INPUT_ROLE_BY_CORPUS_ID: Readonly<Record<string, string>> = {
  local_conversion_rate: FORECAST_INPUT_IDS.conversion,
  price_achieved: FORECAST_INPUT_IDS.price,
  refund_rate: FORECAST_INPUT_IDS.refundRate,
  chargeback_rate: FORECAST_INPUT_IDS.chargebackRate,
  cac: FORECAST_INPUT_IDS.cac,
  rights_close_probability: FORECAST_INPUT_IDS.closeProbability,
  schedule_slip_days: FORECAST_INPUT_IDS.scheduleSlipDays,
};

export interface MappedAssumptionSet {
  /** The set as the engine must see it: engine input ids, absolute units. */
  readonly set: AssumptionSet;
  /** Corpus inputs the forecast engine has no role for. Declared, not modelled. */
  readonly unmodelled: readonly UncertainInput[];
  /** True when the close-probability input was dropped because q = 1. */
  readonly closeProbabilityFixedAtOne: boolean;
  /** Worst grade among the inputs the engine actually consumes. Explains width. */
  readonly widestGrade: EvidenceGrade;
}

/**
 * Rename an input onto an engine role.
 *
 * Written as an exhaustive switch rather than one spread over the union: a
 * spread of a discriminated union widens every member's fields to optional and
 * stops being assignable back to it, which is a compile error the first time
 * and a silent shape change if anyone ever loosens the type.
 */
function withId(input: UncertainInput, id: string): UncertainInput {
  switch (input.kind) {
    case "rate":
      return { ...input, id };
    case "pert":
      return { ...input, id };
    case "lognormal":
      return { ...input, id };
    case "categorical":
      return { ...input, id };
    case "fixed":
      return { ...input, id };
  }
}

/** Scale a fraction-of-list PERT onto absolute minor units. */
function toAbsolutePrice(input: UncertainInput, listPriceMinor: number): UncertainInput {
  if (input.kind !== "pert") {
    // Nothing else in the corpus expresses price, but a future set might state
    // it directly. Carry it through under the engine's id rather than guess.
    return withId(input, FORECAST_INPUT_IDS.price);
  }
  const scale = (v: number): number => v * listPriceMinor;
  return {
    id: FORECAST_INPUT_IDS.price,
    label: input.label,
    kind: "pert",
    low: scale(input.low),
    mode: scale(input.mode),
    high: scale(input.high),
    grade: input.grade,
    provenance: input.provenance,
    ...(input.domain === undefined
      ? {}
      : { domain: [scale(input.domain[0]), scale(input.domain[1])] as const }),
  };
}

export interface MapOptions {
  readonly stage: "prospect" | "committed";
  /** Local list price in minor units, from `FunnelInputs.listPrice`. */
  readonly listPriceMinor: number;
}

export function mapAssumptionSet(source: AssumptionSet, options: MapOptions): MappedAssumptionSet {
  const mapped: UncertainInput[] = [];
  const unmodelled: UncertainInput[] = [];
  let closeProbabilityFixedAtOne = false;

  for (const input of source.inputs) {
    const role = INPUT_ROLE_BY_CORPUS_ID[input.id];
    if (role === undefined) {
      unmodelled.push(input);
      continue;
    }
    if (role === FORECAST_INPUT_IDS.closeProbability && options.stage === "committed") {
      closeProbabilityFixedAtOne = true;
      continue;
    }
    if (role === FORECAST_INPUT_IDS.price) {
      mapped.push(toAbsolutePrice(input, options.listPriceMinor));
      continue;
    }
    mapped.push(withId(input, role));
  }

  return {
    set: { ...source, inputs: mapped },
    unmodelled,
    closeProbabilityFixedAtOne,
    widestGrade: widestInputGrade(mapped),
  };
}

/** `rate` inputs widen through kappa; everything else through the PERT spread. */
export const widthMechanismOf = (input: UncertainInput): "kappa" | "spread" =>
  input.kind === "rate" ? "kappa" : "spread";

/** Which inputs differ between two mapped sets, by engine input id. */
export function differingInputIds(
  a: readonly UncertainInput[],
  b: readonly UncertainInput[],
): readonly string[] {
  const byId = new Map(b.map((i) => [i.id, i]));
  const out: string[] = [];
  for (const input of a) {
    const other = byId.get(input.id);
    if (other === undefined || JSON.stringify(other) !== JSON.stringify(input)) out.push(input.id);
  }
  for (const input of b) {
    if (!a.some((i) => i.id === input.id) && !out.includes(input.id)) out.push(input.id);
  }
  return out;
}

/** A one-line, unit-correct summary of an input's central declaration. */
export function describeInput(input: UncertainInput): string {
  switch (input.kind) {
    case "rate":
      return `Beta, mean ${(input.mean * 100).toFixed(2)}%`;
    case "pert":
      return `PERT ${input.low.toFixed(2)} / ${input.mode.toFixed(2)} / ${input.high.toFixed(2)}`;
    case "lognormal":
      return `Lognormal, p50 ${input.p50.toFixed(0)}, p90 ${input.p90.toFixed(0)}`;
    case "categorical":
      return input.options.map((o) => `${o.value} @ ${(o.weight * 100).toFixed(0)}%`).join(", ");
    case "fixed":
      return `Fixed ${input.value}`;
  }
}
