import { describe, expect, it } from "vitest";
import {
  barPath,
  cashCurveGeometry,
  coord,
  domainOf,
  intervalBarGeometry,
  makeScale,
  tornadoGeometry,
  waterfallGeometry,
  type CashPoint,
  type WaterfallStep,
} from "./chart-math";

/** Every path string this module produces must be drawable. */
const expectDrawable = (d: string) => {
  expect(d).not.toMatch(/NaN|Infinity|undefined/);
};

const expectFiniteNumbers = (o: object) => {
  for (const [key, value] of Object.entries(o) as readonly [string, unknown][]) {
    if (typeof value === "number") {
      expect(Number.isFinite(value), `${key} is not finite`).toBe(true);
    }
  }
};

describe("coord and makeScale", () => {
  it("coerces non-finite coordinates to zero", () => {
    expect(coord(Number.NaN)).toBe(0);
    expect(coord(Number.POSITIVE_INFINITY)).toBe(0);
    expect(coord(1.23456)).toBe(1.23);
  });

  it("maps a domain onto a range", () => {
    const scale = makeScale(0, 100, 0, 200);
    expect(scale(0)).toBe(0);
    expect(scale(50)).toBe(100);
    expect(scale(100)).toBe(200);
  });

  it("maps a zero-width domain to the middle of the range instead of dividing by zero", () => {
    const scale = makeScale(5, 5, 0, 100);
    expect(scale(5)).toBe(50);
    expect(scale(999)).toBe(50);
  });

  it("survives non-finite domains", () => {
    const scale = makeScale(Number.NaN, Number.NaN, 0, 100);
    expect(Number.isFinite(scale(1))).toBe(true);
  });
});

describe("domainOf", () => {
  it("always includes zero by default", () => {
    const [min, max] = domainOf([10, 20]);
    expect(min).toBeLessThanOrEqual(0);
    expect(max).toBeGreaterThan(20);
  });

  it("expands an all-equal series so it is still drawable", () => {
    const [min, max] = domainOf([0, 0, 0]);
    expect(min).toBeLessThan(max);
    expect(Number.isFinite(min)).toBe(true);
    expect(Number.isFinite(max)).toBe(true);
  });

  it("falls back to a unit domain when there is nothing finite", () => {
    expect(domainOf([Number.NaN], { includeZero: false })).toEqual([0, 1]);
    expect(domainOf([], { includeZero: false })).toEqual([0, 1]);
  });

  it("handles all-negative series", () => {
    const [min, max] = domainOf([-500, -100]);
    expect(min).toBeLessThan(-500);
    expect(max).toBeGreaterThanOrEqual(0);
  });
});

describe("intervalBarGeometry", () => {
  it("keeps a wide interval wider than a narrow one on the same domain", () => {
    const wide = intervalBarGeometry({ p10: -50_000, p50: 10_000, p90: 200_000, width: 320, height: 46 });
    const narrow = intervalBarGeometry({ p10: 9_000, p50: 10_000, p90: 11_000, width: 320, height: 46 });
    expect(wide.barWidth).toBeGreaterThan(narrow.barWidth);
  });

  it("marks an interval that straddles zero", () => {
    const g = intervalBarGeometry({ p10: -1, p50: 0, p90: 1, width: 320, height: 46 });
    expect(g.straddlesZero).toBe(true);
    const positive = intervalBarGeometry({ p10: 1, p50: 2, p90: 3, width: 320, height: 46 });
    expect(positive.straddlesZero).toBe(false);
  });

  it("produces finite geometry for an all-zero interval", () => {
    const g = intervalBarGeometry({ p10: 0, p50: 0, p90: 0, width: 320, height: 46 });
    expectFiniteNumbers(g);
    expect(g.barWidth).toBeGreaterThan(0);
    expect(g.barHeight).toBeGreaterThan(0);
  });

  it("clamps the median inside the interval when inputs are out of order", () => {
    const g = intervalBarGeometry({ p10: 100, p50: -999, p90: 200, width: 320, height: 46 });
    expect(g.x50).toBeGreaterThanOrEqual(Math.min(g.x10, g.x90));
    expect(g.x50).toBeLessThanOrEqual(Math.max(g.x10, g.x90));
  });

  it("survives a zero-size viewport", () => {
    const g = intervalBarGeometry({ p10: 0, p50: 0, p90: 0, width: 0, height: 0 });
    expectFiniteNumbers(g);
  });

  it("handles an entirely negative interval", () => {
    const g = intervalBarGeometry({ p10: -900, p50: -500, p90: -100, width: 320, height: 46 });
    expectFiniteNumbers(g);
    expect(g.zeroX).toBeGreaterThanOrEqual(Math.max(g.x10, g.x90));
  });
});

describe("tornadoGeometry", () => {
  const bars = [
    { id: "cvr", label: "Conversion", low: -100, high: 400 },
    { id: "price", label: "Realized price", low: 50, high: 900 },
    { id: "cac", label: "CAC", low: 100, high: 200 },
  ];

  it("orders bars by absolute swing, largest first", () => {
    const g = tornadoGeometry(bars, { width: 400, centre: 250 });
    expect(g.rows.map((r) => r.id)).toEqual(["price", "cvr", "cac"]);
    expect(g.rows[0]?.swing).toBe(850);
  });

  it("is stable for equal swings", () => {
    const g = tornadoGeometry(
      [
        { id: "a", label: "A", low: 0, high: 10 },
        { id: "b", label: "B", low: 5, high: 15 },
      ],
      { width: 400 },
    );
    expect(g.rows.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("says which side of the centre line the low end falls on", () => {
    const g = tornadoGeometry(bars, { width: 400, centre: 250 });
    expect(g.rows.find((r) => r.id === "cac")?.lowSide).toBe("left");
  });

  it("produces finite geometry when every bar has zero swing", () => {
    const g = tornadoGeometry(
      [
        { id: "a", label: "A", low: 0, high: 0 },
        { id: "b", label: "B", low: 0, high: 0 },
      ],
      { width: 400, centre: 0 },
    );
    expectFiniteNumbers({ centreX: g.centreX, chartHeight: g.chartHeight });
    for (const row of g.rows) expectFiniteNumbers(row);
    expect(g.rows.every((r) => r.width > 0)).toBe(true);
  });

  it("returns a drawable height with no bars at all", () => {
    const g = tornadoGeometry([], { width: 400 });
    expect(g.rows).toEqual([]);
    expect(g.chartHeight).toBeGreaterThan(0);
  });

  it("tolerates non-finite bar values", () => {
    const g = tornadoGeometry([{ id: "x", label: "X", low: Number.NaN, high: Number.NaN }], { width: 400 });
    for (const row of g.rows) expectFiniteNumbers(row);
  });
});

describe("waterfallGeometry", () => {
  const steps: readonly WaterfallStep[] = [
    { key: "gross", label: "Gross", amount: 10_000, kind: "total" },
    { key: "platform_fees", label: "Platform fees", amount: 1_500, kind: "deduction" },
    { key: "affiliate", label: "Affiliate", amount: 3_400, kind: "deduction" },
    { key: "co_producers", label: "Co-producers", amount: 2_040, kind: "deduction" },
    { key: "producer_residual", label: "Producer residual", amount: 3_060, kind: "residual" },
  ];

  it("carries the running total through the deductions in order", () => {
    const g = waterfallGeometry(steps, { width: 520, height: 180 });
    expect(g.bars.map((b) => b.runningAfter)).toEqual([10_000, 8_500, 5_100, 3_060, 3_060]);
    expect(g.residual).toBe(3_060);
  });

  it("draws the residual from zero, not from the previous bar", () => {
    const g = waterfallGeometry(steps, { width: 520, height: 180 });
    const residual = g.bars[4];
    expect(residual).toBeDefined();
    if (residual !== undefined) {
      expect(Math.abs(residual.y + residual.height - g.baselineY)).toBeLessThan(1.5);
    }
  });

  it("produces finite geometry for an all-zero settlement", () => {
    const zeros = steps.map((s) => ({ ...s, amount: 0 }));
    const g = waterfallGeometry(zeros, { width: 520, height: 180 });
    for (const bar of g.bars) {
      expectFiniteNumbers({ x: bar.x, y: bar.y, width: bar.width, height: bar.height });
      expect(bar.height).toBeGreaterThan(0);
      expect(bar.width).toBeGreaterThan(0);
    }
  });

  it("treats a negative amount as a magnitude rather than reversing the flow", () => {
    const g = waterfallGeometry(
      [
        { key: "gross", label: "Gross", amount: 100, kind: "total" },
        { key: "fee", label: "Fee", amount: -25, kind: "deduction" },
      ],
      { width: 200, height: 100 },
    );
    expect(g.bars[1]?.runningAfter).toBe(75);
  });

  it("handles an empty step list", () => {
    const g = waterfallGeometry([], { width: 200, height: 100 });
    expect(g.bars).toEqual([]);
    expect(Number.isFinite(g.baselineY)).toBe(true);
    expect(g.residual).toBe(0);
  });

  it("keeps a residual below zero on the chart", () => {
    const g = waterfallGeometry(
      [
        { key: "gross", label: "Gross", amount: 100, kind: "total" },
        { key: "fee", label: "Fee", amount: 250, kind: "deduction" },
        { key: "residual", label: "Residual", amount: 0, kind: "residual" },
      ],
      { width: 300, height: 120 },
    );
    expect(g.residual).toBe(-150);
    expect(g.domainMin).toBeLessThan(0);
    for (const bar of g.bars) expectFiniteNumbers({ y: bar.y, height: bar.height });
  });
});

describe("cashCurveGeometry", () => {
  const series: readonly CashPoint[] = [
    { monthIndex: 0, cumulative: -4_000 },
    { monthIndex: 1, cumulative: -6_500 },
    { monthIndex: 2, cumulative: -3_000 },
    { monthIndex: 3, cumulative: 500 },
    { monthIndex: 4, cumulative: 4_200 },
  ];

  it("builds a drawable path", () => {
    const g = cashCurveGeometry(series, { width: 560, height: 190 });
    expectDrawable(g.path);
    expect(g.path.startsWith("M ")).toBe(true);
    expect(g.points).toHaveLength(5);
  });

  it("marks the trough and the break-even point", () => {
    const g = cashCurveGeometry(series, { width: 560, height: 190 });
    expect(g.trough?.monthIndex).toBe(1);
    expect(g.breakEven?.monthIndex).toBe(3);
  });

  it("reports no break-even when cash never returns to zero", () => {
    const g = cashCurveGeometry(
      [
        { monthIndex: 0, cumulative: -100 },
        { monthIndex: 1, cumulative: -200 },
      ],
      { width: 560, height: 190 },
    );
    expect(g.breakEven).toBeNull();
    expect(g.trough?.monthIndex).toBe(1);
  });

  it("reports no break-even when cash never goes negative", () => {
    const g = cashCurveGeometry(
      [
        { monthIndex: 0, cumulative: 10 },
        { monthIndex: 1, cumulative: 20 },
      ],
      { width: 560, height: 190 },
    );
    expect(g.breakEven).toBeNull();
  });

  it("draws a single point without producing NaN", () => {
    const g = cashCurveGeometry([{ monthIndex: 3, cumulative: -50 }], { width: 560, height: 190 });
    expectDrawable(g.path);
    expect(g.points).toHaveLength(1);
    expect(g.trough?.monthIndex).toBe(3);
  });

  it("draws an all-zero series flat rather than not at all", () => {
    const g = cashCurveGeometry(
      [
        { monthIndex: 0, cumulative: 0 },
        { monthIndex: 1, cumulative: 0 },
        { monthIndex: 2, cumulative: 0 },
      ],
      { width: 560, height: 190 },
    );
    expectDrawable(g.path);
    expect(Number.isFinite(g.zeroY)).toBe(true);
    for (const p of g.points) expectFiniteNumbers({ x: p.x, y: p.y });
  });

  it("returns an empty, non-crashing geometry for an empty series", () => {
    const g = cashCurveGeometry([], { width: 560, height: 190 });
    expect(g.path).toBe("");
    expect(g.trough).toBeNull();
    expect(g.breakEven).toBeNull();
    expect(Number.isFinite(g.zeroY)).toBe(true);
  });

  it("drops non-finite points instead of poisoning the path", () => {
    const g = cashCurveGeometry(
      [
        { monthIndex: 0, cumulative: -10 },
        { monthIndex: 1, cumulative: Number.NaN },
        { monthIndex: 2, cumulative: 10 },
      ],
      { width: 560, height: 190 },
    );
    expect(g.points).toHaveLength(2);
    expectDrawable(g.path);
  });
});

describe("barPath", () => {
  it("never emits NaN, even at zero size", () => {
    expectDrawable(barPath(0, 0, 0, 0));
    expectDrawable(barPath(Number.NaN, Number.NaN, Number.NaN, Number.NaN));
    expectDrawable(barPath(10, 10, 40, 20, 4));
  });

  it("closes a real rectangle", () => {
    expect(barPath(10, 10, 40, 20, 4).endsWith("Z")).toBe(true);
  });
});
