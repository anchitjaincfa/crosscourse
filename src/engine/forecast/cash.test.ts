import { describe, expect, it } from "vitest";
import {
  applyPpm,
  breakEvenIndex,
  cumulate,
  floorDiv,
  meanBig,
  minCumulative,
  peakWorkingCapital,
  peakWorkingCapitalFromFlows,
  percentile,
} from "./cash";

const series = (...xs: number[]): BigInt64Array => BigInt64Array.from(xs.map((x) => BigInt(x)));

describe("cash arithmetic", () => {
  it("cumulates flows into K_t", () => {
    expect(Array.from(cumulate(series(3, -1, -5, 10)))).toEqual([3n, 2n, -3n, 7n]);
  });

  it("PWC is max(0, -min K_t)", () => {
    expect(peakWorkingCapitalFromFlows(series(-10, -5, 30))).toBe(15n);
    expect(peakWorkingCapitalFromFlows(series(10, 5))).toBe(0n);
    expect(minCumulative(series(-10, -5, 30))).toBe(-15n);
    expect(peakWorkingCapital(cumulate(series(-10, -5, 30)))).toBe(15n);
  });
});

describe("break-even is the LAST recovery, not the first crossing", () => {
  it("ignores a temporary crossing followed by a dip", () => {
    // Cumulative cash: negative, crosses zero at index 3, dips negative again at
    // index 5, and only recovers for good at index 8. Break-even is 8.
    const cumulativeSeries = series(-100, -60, -20, 5, 2, -30, -10, -1, 4, 20, 40);
    expect(breakEvenIndex(cumulativeSeries)).toBe(8);
  });

  it("is 0 when the series never goes negative", () => {
    expect(breakEvenIndex(series(0, 1, 2))).toBe(0);
  });

  it("is undefined when the series ends negative", () => {
    expect(breakEvenIndex(series(-5, 3, -1))).toBeUndefined();
    expect(breakEvenIndex(series())).toBeUndefined();
  });

  it("handles a single trailing recovery at the very end", () => {
    expect(breakEvenIndex(series(-5, -4, -3, 0))).toBe(3);
  });
});

describe("percentiles and integer money helpers", () => {
  it("uses nearest rank on an ascending series", () => {
    const s = series(1, 2, 3, 4, 5, 6, 7, 8, 9, 10);
    expect(percentile(s, 0.1)).toBe(1n);
    expect(percentile(s, 0.5)).toBe(5n);
    expect(percentile(s, 0.9)).toBe(9n);
    expect(percentile(s, 1)).toBe(10n);
    expect(percentile(series(), 0.5)).toBe(0n);
  });

  it("floors division toward negative infinity", () => {
    expect(floorDiv(-7n, 2n)).toBe(-4n);
    expect(floorDiv(7n, 2n)).toBe(3n);
    expect(floorDiv(7n, 0n)).toBe(0n);
    expect(meanBig(series(1, 2, 4))).toBe(2n);
  });

  it("applies integer ppm rates without floating point", () => {
    expect(applyPpm(3208n, 100_000)).toBe(320n);
    expect(applyPpm(10_000n, 99_000)).toBe(990n);
  });
});
