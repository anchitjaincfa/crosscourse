/**
 * The corpus/engine input-id seam.
 *
 * Both sides compile and both sides pass their own tests while disagreeing
 * about the NAME of every second input. `resolveInputs` in the engine silently
 * substitutes a documented default for anything it cannot find, so unmapped the
 * forecast runs with conversion = 0 and close probability = 1 and reports a
 * confident, wrong number. These tests exist so that mismatch can never come
 * back quietly.
 */
import { describe, expect, it } from "vitest";
import { ASSUMPTION_SETS } from "@/corpus";
import { FORECAST_INPUT_IDS } from "@/engine/forecast";
import { INPUT_ROLE_BY_CORPUS_ID, describeInput, mapAssumptionSet, widthMechanismOf } from "./assumptions";

const base = ASSUMPTION_SETS.find((s) => s.name === "Base");
if (base === undefined) throw new Error("corpus has no Base assumption set");

const LIST_PRICE_MINOR = 4_400;

describe("mapAssumptionSet", () => {
  it("renames every corpus input onto the engine role it fills", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    const ids = mapped.set.inputs.map((i) => i.id);
    expect(ids).toContain(FORECAST_INPUT_IDS.conversion);
    expect(ids).toContain(FORECAST_INPUT_IDS.price);
    expect(ids).toContain(FORECAST_INPUT_IDS.cac);
    expect(ids).toContain(FORECAST_INPUT_IDS.refundRate);
    expect(ids).toContain(FORECAST_INPUT_IDS.chargebackRate);
    expect(ids).toContain(FORECAST_INPUT_IDS.closeProbability);
    expect(ids).toContain(FORECAST_INPUT_IDS.scheduleSlipDays);
  });

  it("leaves no corpus id in the set that the engine would silently default", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    const engineIds = new Set<string>(Object.values(FORECAST_INPUT_IDS));
    for (const input of mapped.set.inputs) {
      expect(engineIds.has(input.id)).toBe(true);
    }
  });

  it("scales the realised-price PERT from a fraction of list onto minor units", () => {
    const source = base.inputs.find((i) => i.id === "price_achieved");
    if (source === undefined || source.kind !== "pert") throw new Error("expected a price PERT");
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    const price = mapped.set.inputs.find((i) => i.id === FORECAST_INPUT_IDS.price);
    if (price === undefined || price.kind !== "pert") throw new Error("expected a mapped price PERT");

    expect(price.low).toBeCloseTo(source.low * LIST_PRICE_MINOR, 6);
    expect(price.mode).toBeCloseTo(source.mode * LIST_PRICE_MINOR, 6);
    expect(price.high).toBeCloseTo(source.high * LIST_PRICE_MINOR, 6);
    expect(price.domain?.[1]).toBeCloseTo(LIST_PRICE_MINOR, 6);
    // Units changed; evidence did not.
    expect(price.grade).toBe(source.grade);
    expect(price.provenance).toEqual(source.provenance);
  });

  it("drops close probability at committed stage so the engine's q = 1 applies", () => {
    const mapped = mapAssumptionSet(base, { stage: "committed", listPriceMinor: LIST_PRICE_MINOR });
    expect(mapped.closeProbabilityFixedAtOne).toBe(true);
    expect(mapped.set.inputs.some((i) => i.id === FORECAST_INPUT_IDS.closeProbability)).toBe(false);
  });

  it("keeps close probability at prospect stage, where it is the whole point", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    expect(mapped.closeProbabilityFixedAtOne).toBe(false);
    const q = mapped.set.inputs.find((i) => i.id === FORECAST_INPUT_IDS.closeProbability);
    expect(q?.kind).toBe("rate");
  });

  it("keeps a declared input the engine has no role for, visibly, rather than dropping it", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    expect(mapped.unmodelled.map((i) => i.id)).toEqual(["installment_failure_rate"]);
    expect(INPUT_ROLE_BY_CORPUS_ID["installment_failure_rate"]).toBeUndefined();
  });

  it("reports the worst grade among the inputs the engine consumes, for display only", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    const grades = mapped.set.inputs.map((i) => i.grade);
    expect(grades).toContain(mapped.widestGrade);
    for (const grade of grades) {
      expect(grade <= mapped.widestGrade).toBe(true);
    }
  });
});

describe("input presentation", () => {
  it("says which mechanism widened each input", () => {
    const mapped = mapAssumptionSet(base, { stage: "prospect", listPriceMinor: LIST_PRICE_MINOR });
    for (const input of mapped.set.inputs) {
      expect(widthMechanismOf(input)).toBe(input.kind === "rate" ? "kappa" : "spread");
    }
  });

  it("describes every input kind without inventing units", () => {
    for (const input of base.inputs) {
      expect(describeInput(input).length).toBeGreaterThan(0);
    }
  });
});
