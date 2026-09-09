/**
 * Evidence grading — ACYCLIC BY CONSTRUCTION.
 *
 * Each uncertain input's OWN grade sets its OWN width and nothing else:
 *   - `rate` inputs get GRADE_KAPPA[grade] as the Beta concentration. Lower
 *     kappa == weaker evidence == a wider Beta around the same mean.
 *   - `pert` inputs get GRADE_PERT_SPREAD[grade] multiplying the low/high
 *     spread AROUND THE MODE, then clamped to the input's physical `domain`.
 *   - `lognormal` inputs get their spread widened by stretching p90 away from
 *     p50 by the same multiplier, which preserves the median.
 *
 * THERE IS DELIBERATELY NO AGGREGATE GRADE FED BACK INTO ANY DISTRIBUTION.
 * An opportunity-level grade derived from the inputs, then used to widen those
 * same inputs, is circular: the width would depend on a summary of the widths.
 * `widestInputGrade` exists ONLY to explain to a reader why an interval is wide.
 * It must never enter a calculation. Grep for its use before "improving" this.
 */
import type { EvidenceGrade, UncertainInput } from "@/contracts";
import { EVIDENCE_GRADES, GRADE_KAPPA, GRADE_PERT_SPREAD } from "@/contracts";
import { categoricalMean, Z90 } from "./distributions";

/** Beta concentration implied by an input's own grade. */
export const kappaFor = (grade: EvidenceGrade): number => GRADE_KAPPA[grade];

/** PERT spread multiplier implied by an input's own grade. */
export const spreadFor = (grade: EvidenceGrade): number => GRADE_PERT_SPREAD[grade];

export interface PertBounds {
  readonly low: number;
  readonly mode: number;
  readonly high: number;
}

/** Widen a PERT triple around its MODE, then clamp to the physical domain. */
export function gradedPert(
  low: number,
  mode: number,
  high: number,
  grade: EvidenceGrade,
  domain?: readonly [number, number],
): PertBounds {
  const k = spreadFor(grade);
  let lo = mode - (mode - low) * k;
  let hi = mode + (high - mode) * k;
  if (domain) {
    const dLo = Math.min(domain[0], domain[1]);
    const dHi = Math.max(domain[0], domain[1]);
    lo = Math.min(Math.max(lo, dLo), dHi);
    hi = Math.min(Math.max(hi, dLo), dHi);
  }
  const m = Math.min(Math.max(mode, Math.min(lo, hi)), Math.max(lo, hi));
  return { low: Math.min(lo, hi), mode: m, high: Math.max(lo, hi) };
}

/** Widen a lognormal by stretching p90 away from p50. The median is preserved. */
export function gradedLognormal(p50: number, p90: number, grade: EvidenceGrade): { p50: number; p90: number } {
  const k = spreadFor(grade);
  if (!(p50 > 0)) return { p50, p90 };
  const sigma = Math.max(0, (Math.log(Math.max(p90, p50)) - Math.log(p50)) / Z90);
  return { p50, p90: p50 * Math.exp(sigma * k * Z90) };
}

/** The value an input takes when everything is held at its centre (tornado base). */
export function centralValue(input: UncertainInput): number {
  switch (input.kind) {
    case "rate":
      return input.mean;
    case "pert":
      return input.mode;
    case "lognormal":
      return input.p50;
    case "categorical":
      return categoricalMean(input.options);
    case "fixed":
      return input.value;
  }
}

/**
 * The low/high pair a one-at-a-time tornado moves an input to. These are the
 * GRADE-WIDENED bounds, so a D-graded input swings further than an A-graded one
 * with the same central estimate — which is the whole point of grading.
 */
export function sensitivityBounds(input: UncertainInput): { low: number; high: number } {
  switch (input.kind) {
    case "rate": {
      const kappa = kappaFor(input.grade);
      const m = Math.min(Math.max(input.mean, 0), 1);
      if (m <= 0 || m >= 1 || !(kappa > 0)) return { low: m, high: m };
      const sd = Math.sqrt((m * (1 - m)) / (kappa + 1));
      return {
        low: Math.min(Math.max(m - Z90 * sd, 0), 1),
        high: Math.min(Math.max(m + Z90 * sd, 0), 1),
      };
    }
    case "pert": {
      const b = gradedPert(input.low, input.mode, input.high, input.grade, input.domain);
      return { low: b.low, high: b.high };
    }
    case "lognormal": {
      const g = gradedLognormal(input.p50, input.p90, input.grade);
      const sigma = Math.max(0, (Math.log(g.p90) - Math.log(g.p50)) / Z90);
      return { low: g.p50 * Math.exp(-Z90 * sigma), high: g.p90 };
    }
    case "categorical": {
      let lo = Number.POSITIVE_INFINITY;
      let hi = Number.NEGATIVE_INFINITY;
      for (const o of input.options) {
        if (!(o.weight > 0)) continue;
        lo = Math.min(lo, o.value);
        hi = Math.max(hi, o.value);
      }
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
        const v = centralValue(input);
        return { low: v, high: v };
      }
      return { low: lo, high: hi };
    }
    case "fixed":
      return { low: input.value, high: input.value };
  }
}

/** Map of input id -> its own grade. Reported verbatim; never aggregated. */
export function inputGradeMap(inputs: readonly UncertainInput[]): Record<string, EvidenceGrade> {
  const out: Record<string, EvidenceGrade> = {};
  for (const i of inputs) out[i.id] = i.grade;
  return out;
}

/**
 * The worst grade present. DISPLAY ONLY — it explains interval width, it never
 * sets it. If you find yourself passing this into a sampler, stop: that is the
 * circularity this module exists to prevent.
 */
export function widestInputGrade(inputs: readonly UncertainInput[]): EvidenceGrade {
  let worstIndex = 0;
  for (const i of inputs) {
    const idx = EVIDENCE_GRADES.indexOf(i.grade);
    if (idx > worstIndex) worstIndex = idx;
  }
  return EVIDENCE_GRADES[worstIndex] ?? "A";
}
