import { describe, expect, it } from "vitest";
import { money, toMinor } from "@/contracts";
import {
  MAX_CANDIDATES,
  allocate,
  greedyByValueForComparison,
  type AllocationCandidate,
} from "./allocation";

const candidate = (
  id: string,
  costMinor: number,
  valueMinor: number,
  over: Partial<AllocationCandidate> = {},
): AllocationCandidate => ({
  id,
  label: id,
  locale: "pt-BR",
  category: "business",
  cost: money(costMinor),
  studioHours: 1,
  value: money(valueMinor),
  ...over,
});

describe("exactness: greedy-by-value gets this wrong", () => {
  /**
   * Hand-checkable. Budget 1000 minor units, hours 10.
   *   A: cost 600, value 700
   *   B: cost 500, value 500
   *   C: cost 500, value 500
   * Greedy takes A first (highest value), then neither B nor C fits: total 700.
   * The exact answer is B + C: cost 1000, value 1000.
   */
  const board = [candidate("A", 600, 700), candidate("B", 500, 500), candidate("C", 500, 500)];
  const constraints = { budget: money(1000), studioHours: 10 };

  it("greedy-by-value returns 700", () => {
    const g = greedyByValueForComparison(board, constraints);
    expect(g.chosen.map((c) => c.id)).toEqual(["A"]);
    expect(g.totalValue).toEqual(money(700));
  });

  it("exact enumeration returns 1000", () => {
    const r = allocate(board, constraints);
    expect(r.chosen.map((c) => c.id)).toEqual(["B", "C"]);
    expect(r.totalValue).toEqual(money(1000));
    expect(r.totalCost).toEqual(money(1000));
    expect(r.remainingBudget).toEqual(money(0));
    expect(r.method).toBe("exact-subset-enumeration");
    expect(r.note).toContain("Optimal only for these inputs and constraints");
  });

  it("enumerates every subset, pruning none", () => {
    expect(allocate(board, constraints).subsetsEvaluated).toBe(8);
  });
});

describe("both constraints bind", () => {
  it("respects the studio-hour cap independently of cash", () => {
    const board = [
      candidate("A", 100, 900, { studioHours: 9 }),
      candidate("B", 100, 500, { studioHours: 2 }),
      candidate("C", 100, 500, { studioHours: 2 }),
    ];
    const r = allocate(board, { budget: money(10_000), studioHours: 4 });
    expect(r.chosen.map((c) => c.id)).toEqual(["B", "C"]);
    expect(r.totalStudioHours).toBe(4);
    expect(r.remainingStudioHours).toBe(0);
  });

  it("chooses nothing when nothing fits", () => {
    const r = allocate([candidate("A", 10_000, 99_999)], { budget: money(10), studioHours: 0 });
    expect(r.chosen).toEqual([]);
    expect(r.totalValue).toEqual(money(0));
    expect(r.warnings).toEqual([]);
  });

  it("breaks ties toward fewer editions for the same value", () => {
    // A alone and B+C are both worth 1000 and both fit the 2-hour cap, and no
    // richer combination fits: the smaller set wins.
    const board = [
      candidate("A", 100, 1000, { studioHours: 2 }),
      candidate("B", 100, 500, { studioHours: 1 }),
      candidate("C", 100, 500, { studioHours: 1 }),
    ];
    const r = allocate(board, { budget: money(1000), studioHours: 2 });
    expect(r.chosen.map((c) => c.id)).toEqual(["A"]);
    expect(r.totalValue).toEqual(money(1000));
  });
});

describe("concentration warnings", () => {
  it("warns when one locale or one category dominates the selected value", () => {
    const board = [
      candidate("A", 100, 800, { locale: "pt-BR", category: "business" }),
      candidate("B", 100, 200, { locale: "es-MX", category: "design" }),
    ];
    const r = allocate(board, { budget: money(1000), studioHours: 10 });
    expect(r.chosen).toHaveLength(2);
    const locale = r.warnings.find((w) => w.dimension === "locale");
    expect(locale?.key).toBe("pt-BR");
    expect(locale?.sharePpm).toBe(800_000);
    expect(r.warnings.find((w) => w.dimension === "category")?.key).toBe("business");
  });

  it("is silent below the threshold and honours a caller's threshold", () => {
    const board = [
      candidate("A", 100, 500, { locale: "pt-BR", category: "business" }),
      candidate("B", 100, 500, { locale: "es-MX", category: "design" }),
    ];
    const c = { budget: money(1000), studioHours: 10 };
    expect(allocate(board, c).warnings).toEqual([]);
    expect(allocate(board, { ...c, concentrationThresholdPpm: 400_000 }).warnings).toHaveLength(4);
  });

  it("computes shares as integer ppm, never as floating-point money", () => {
    const board = [
      candidate("A", 100, 2, { locale: "pt-BR" }),
      candidate("B", 100, 1, { locale: "es-MX" }),
    ];
    const r = allocate(board, { budget: money(1000), studioHours: 10 });
    const w = r.warnings.find((x) => x.dimension === "locale");
    // 2/3 floored in ppm, not 0.6666666666666666.
    expect(w?.sharePpm).toBe(666_666);
    expect(Number.isInteger(w?.sharePpm)).toBe(true);
  });
});

describe("it refuses rather than degrading", () => {
  it("accepts exactly MAX_CANDIDATES", () => {
    const board = Array.from({ length: MAX_CANDIDATES }, (_, i) => candidate(`c${i}`, 1, 1));
    const r = allocate(board, { budget: money(MAX_CANDIDATES), studioHours: MAX_CANDIDATES });
    expect(r.chosen).toHaveLength(MAX_CANDIDATES);
    expect(r.subsetsEvaluated).toBe(4096);
  });

  it("throws on 13 candidates instead of falling back to a heuristic", () => {
    const board = Array.from({ length: MAX_CANDIDATES + 1 }, (_, i) => candidate(`c${i}`, 1, 1));
    expect(() => allocate(board, { budget: money(100), studioHours: 100 })).toThrow(
      /refuses above 12 candidates/,
    );
  });

  it("throws on a currency mismatch instead of converting", () => {
    const board = [candidate("A", 100, 100, { cost: money(100, "BRL") })];
    expect(() => allocate(board, { budget: money(1000), studioHours: 10 })).toThrow(/currency mismatch/);
  });
});

describe("money discipline", () => {
  it("returns minor-unit decimal strings, and totals reconcile exactly", () => {
    const board = [candidate("A", 333, 777), candidate("B", 334, 778)];
    const r = allocate(board, { budget: money(1000), studioHours: 10 });
    expect(typeof r.totalValue.minor).toBe("string");
    expect(toMinor(r.totalValue)).toBe(1555n);
    expect(toMinor(r.totalCost) + toMinor(r.remainingBudget)).toBe(1000n);
  });
});
