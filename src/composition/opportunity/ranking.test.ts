/**
 * The ranking key is the thing a reader will most confidently assume is a bug,
 * so it is the thing most worth pinning: prospects and committed editions rank
 * by DIFFERENT keys, and nothing here ever blends the three reported numbers.
 */
import { describe, expect, it } from "vitest";
import { money, type ForecastResult, type Money } from "@/contracts";
import {
  MIXED_RANKING_NOTE,
  TRIAD_NOTE,
  compareMoneyDesc,
  defaultOrder,
  forecastStageOf,
  rankingKeyFor,
  rankingLabelFor,
  rankingValueOf,
  sortValueOfMoney,
} from "./ranking";

const result = (overrides: Partial<ForecastResult> = {}): ForecastResult => ({
  stage: "prospect",
  draws: 100,
  seed: 1,
  contributionP10: money(-500_00),
  contributionP50: money(-180_000),
  contributionP90: money(900_00),
  contributionExpected: money(42_000),
  contributionP50ConditionalOnClose: money(310_000),
  lossProbabilityPpm: 550_000,
  peakWorkingCapitalP90: money(700_000),
  monthly: [],
  sensitivity: [],
  widestInputGrade: "C",
  inputGrades: {},
  ...overrides,
});

describe("ranking key by stage", () => {
  it("ranks prospects by expected contribution", () => {
    expect(rankingKeyFor("prospect")).toBe("contributionExpected");
    expect(rankingLabelFor("prospect")).toContain("Expected");
  });

  it("ranks committed editions by P50", () => {
    expect(rankingKeyFor("committed")).toBe("contributionP50");
    expect(rankingLabelFor("committed")).toContain("P50");
  });

  it("reads the stage's own key off a result, never the other one", () => {
    const r = result();
    expect(rankingValueOf(r, "prospect")).toEqual(r.contributionExpected);
    expect(rankingValueOf(r, "committed")).toEqual(r.contributionP50);
  });

  it("does not rank a prospect by a median that collapsed to minus diligence", () => {
    // Two prospects with an identical, collapsed P50 and different expected
    // values. Ranking by P50 would tie them; the expected value separates them.
    const a = result({ contributionP50: money(-180_000), contributionExpected: money(42_000) });
    const b = result({ contributionP50: money(-180_000), contributionExpected: money(310_000) });
    expect(rankingValueOf(a, "prospect")).not.toEqual(rankingValueOf(b, "prospect"));
    expect(rankingValueOf(a, "committed")).toEqual(rankingValueOf(b, "committed"));
  });

  it("has no forecast stage for an archived opportunity", () => {
    expect(forecastStageOf("archived")).toBeNull();
    expect(forecastStageOf("prospect")).toBe("prospect");
    expect(forecastStageOf("committed")).toBe("committed");
  });
});

describe("ordering", () => {
  it("compares money as bigint minor units, descending, nulls last", () => {
    expect(compareMoneyDesc(money(200n), money(100n))).toBeLessThan(0);
    expect(compareMoneyDesc(money(100n), money(200n))).toBeGreaterThan(0);
    expect(compareMoneyDesc(money(100n), money(100n))).toBe(0);
    expect(compareMoneyDesc(null, money(1n))).toBeGreaterThan(0);
    expect(compareMoneyDesc(money(1n), null)).toBeLessThan(0);
    expect(compareMoneyDesc(null, null)).toBe(0);
  });

  it("compares beyond the safe integer range without a float", () => {
    const big: Money = money("9007199254740993");
    const bigger: Money = money("9007199254740995");
    expect(compareMoneyDesc(bigger, big)).toBeLessThan(0);
  });

  it("never interleaves the two stages, because their keys are not comparable", () => {
    const rows = [
      { id: "p-high", stage: "prospect" as const, rankingValue: money(900_000n) },
      { id: "c-low", stage: "committed" as const, rankingValue: money(10n) },
      { id: "c-high", stage: "committed" as const, rankingValue: money(20n) },
      { id: "a", stage: "archived" as const, rankingValue: null },
      { id: "p-low", stage: "prospect" as const, rankingValue: money(5n) },
    ];
    expect(defaultOrder(rows).map((r) => r.id)).toEqual([
      "c-high",
      "c-low",
      "p-high",
      "p-low",
      "a",
    ]);
  });

  it("puts unpriced rows last within their own stage block", () => {
    const rows = [
      { id: "unpriced", stage: "committed" as const, rankingValue: null },
      { id: "priced", stage: "committed" as const, rankingValue: money(-1n) },
    ];
    expect(defaultOrder(rows).map((r) => r.id)).toEqual(["priced", "unpriced"]);
  });

  it("exposes a sort scalar that is ordering-only and null-safe", () => {
    expect(sortValueOfMoney(money(1234n))).toBe(1234);
    expect(sortValueOfMoney(null)).toBeNull();
  });
});

describe("the notes a reader needs", () => {
  it("explains the two ranking keys in one line", () => {
    expect(MIXED_RANKING_NOTE).toMatch(/EXPECTED/);
    expect(MIXED_RANKING_NOTE).toMatch(/P50/);
  });

  it("refuses the idea of a risk-adjusted median", () => {
    expect(TRIAD_NOTE).toMatch(/never blended/i);
    expect(TRIAD_NOTE.toLowerCase()).toContain("no risk-adjusted p50");
  });
});
