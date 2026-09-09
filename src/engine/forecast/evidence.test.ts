import { describe, expect, it } from "vitest";
import type { UncertainInput } from "@/contracts";
import { EVIDENCE_GRADES, GRADE_KAPPA, GRADE_PERT_SPREAD, isoDate } from "@/contracts";
import {
  centralValue,
  gradedLognormal,
  gradedPert,
  inputGradeMap,
  kappaFor,
  sensitivityBounds,
  spreadFor,
  widestInputGrade,
} from "./evidence";

const prov = { kind: "declared", sourceAsOf: isoDate("2026-09-01") } as const;

describe("grade -> width, per input, acyclically", () => {
  it("reads kappa and spread straight from the contracts table", () => {
    for (const g of EVIDENCE_GRADES) {
      expect(kappaFor(g)).toBe(GRADE_KAPPA[g]);
      expect(spreadFor(g)).toBe(GRADE_PERT_SPREAD[g]);
    }
  });

  it("widens a PERT around the mode as the grade falls", () => {
    let previous = 0;
    for (const g of EVIDENCE_GRADES) {
      const b = gradedPert(10, 20, 40, g);
      expect(b.mode).toBe(20);
      const width = b.high - b.low;
      expect(width).toBeGreaterThanOrEqual(previous);
      previous = width;
    }
  });

  it("clamps widened PERT bounds to the physical domain", () => {
    const b = gradedPert(0.05, 0.2, 0.9, "D", [0, 1]);
    expect(b.low).toBeGreaterThanOrEqual(0);
    expect(b.high).toBeLessThanOrEqual(1);
  });

  it("widens a lognormal while preserving the median", () => {
    const g = gradedLognormal(1000, 2000, "D");
    expect(g.p50).toBe(1000);
    expect(g.p90).toBeGreaterThan(2000);
    expect(gradedLognormal(1000, 1000, "D").p90).toBe(1000);
  });

  it("reports the worst grade for display, and every grade individually", () => {
    const list: UncertainInput[] = [
      { id: "a", label: "A", kind: "fixed", value: 1, grade: "A", provenance: prov },
      { id: "b", label: "B", kind: "fixed", value: 1, grade: "C", provenance: prov },
      { id: "c", label: "C", kind: "fixed", value: 1, grade: "B", provenance: prov },
    ];
    expect(widestInputGrade(list)).toBe("C");
    expect(inputGradeMap(list)).toEqual({ a: "A", b: "C", c: "B" });
    expect(widestInputGrade([])).toBe("A");
  });

  it("gives a central value and graded bounds for every input kind", () => {
    const cases: UncertainInput[] = [
      { id: "r", label: "r", kind: "rate", mean: 0.2, grade: "C", provenance: prov },
      { id: "p", label: "p", kind: "pert", low: 1, mode: 2, high: 4, grade: "B", provenance: prov },
      { id: "l", label: "l", kind: "lognormal", p50: 100, p90: 220, grade: "A", provenance: prov },
      {
        id: "c",
        label: "c",
        kind: "categorical",
        options: [
          { value: 1, weight: 1 },
          { value: 5, weight: 1 },
        ],
        grade: "D",
        provenance: prov,
      },
      { id: "f", label: "f", kind: "fixed", value: 9, grade: "A", provenance: prov },
    ];
    for (const c of cases) {
      const centre = centralValue(c);
      const b = sensitivityBounds(c);
      expect(Number.isFinite(centre)).toBe(true);
      expect(Number.isFinite(b.low)).toBe(true);
      expect(Number.isFinite(b.high)).toBe(true);
      expect(b.low).toBeLessThanOrEqual(b.high);
    }
    expect(centralValue(cases[4] as UncertainInput)).toBe(9);
  });

  it("widens rate bounds as the grade falls", () => {
    const at = (grade: "A" | "D") =>
      sensitivityBounds({ id: "r", label: "r", kind: "rate", mean: 0.2, grade, provenance: prov });
    const a = at("A");
    const d = at("D");
    expect(d.high - d.low).toBeGreaterThan(a.high - a.low);
  });

  it("degenerate rate means collapse to a point", () => {
    const zero = sensitivityBounds({ id: "r", label: "r", kind: "rate", mean: 0, grade: "D", provenance: prov });
    expect(zero).toEqual({ low: 0, high: 0 });
    const one = sensitivityBounds({ id: "r", label: "r", kind: "rate", mean: 1, grade: "D", provenance: prov });
    expect(one).toEqual({ low: 1, high: 1 });
  });
});
