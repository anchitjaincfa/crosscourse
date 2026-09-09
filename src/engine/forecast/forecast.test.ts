import { describe, expect, it } from "vitest";
import type { ForecastResult, UncertainInput } from "@/contracts";
import { isoDate, money } from "@/contracts";
import { runForecast } from "./index";
import { createRng } from "./rng";
import { inputs, testPorts, testRequest } from "./testkit";

const prov = { kind: "declared", sourceAsOf: isoDate("2026-09-01") } as const;

const closeProbability = (q: number): UncertainInput => ({
  id: "close_probability",
  label: "Rights close probability",
  kind: "fixed",
  value: q,
  grade: "C",
  provenance: prov,
});

const withGrade = (id: string, grade: "A" | "B" | "C" | "D"): UncertainInput[] =>
  inputs().map((i) => (i.id === id ? ({ ...i, grade } as UncertainInput) : i));

const minor = (m: { minor: string }): bigint => BigInt(m.minor);

/** Walk every field of a result and prove nothing is NaN or Infinity. */
function assertFinite(result: ForecastResult, label: string): void {
  const walk = (value: unknown, path: string): void => {
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw new Error(`${label}: non-finite number at ${path}: ${value}`);
      return;
    }
    if (typeof value === "string") {
      if (/^-?\d+$/.test(value) || !path.endsWith(".minor")) return;
      throw new Error(`${label}: malformed minor-unit string at ${path}: ${value}`);
    }
    if (Array.isArray(value)) {
      value.forEach((v, i) => walk(v, `${path}[${i}]`));
      return;
    }
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
    }
  };
  walk(result, "result");
}

describe("determinism", () => {
  it("is byte-identical for the same seed, and different for another", () => {
    const request = testRequest({ draws: 500, seed: 20260908 });
    const a = JSON.stringify(runForecast(request, testPorts));
    const b = JSON.stringify(runForecast(request, testPorts));
    expect(a).toBe(b);
    const other = JSON.stringify(runForecast({ ...request, seed: 20260909 }, testPorts));
    expect(other).not.toBe(a);
  });

  it("reports the seed it actually used", () => {
    const result = runForecast(testRequest({ draws: 50, seed: 12345 }), testPorts);
    expect(result.seed).toBe(12345);
    expect(result.draws).toBe(50);
    expect(result.monthly).toHaveLength(12);
    expect(result.monthly[0]?.month).toBe("2026-09-08");
    expect(result.monthly[11]?.month).toBe("2027-08-08");
  });
});

describe("stage semantics", () => {
  it("throws when a committed forecast carries a non-zero diligence cost", () => {
    expect(() =>
      runForecast(testRequest({ stage: "committed", costs: { diligence: money(2500) } }), testPorts),
    ).toThrow(/diligence/);
    // The same cost is legitimate at prospect stage.
    expect(() =>
      runForecast(
        testRequest({ stage: "prospect", draws: 50, costs: { diligence: money(2500) } }),
        testPorts,
      ),
    ).not.toThrow();
  });

  it("reports a close-conditional median only at prospect stage", () => {
    const committed = runForecast(testRequest({ draws: 200 }), testPorts);
    expect(committed.contributionP50ConditionalOnClose).toBeUndefined();
    const prospect = runForecast(
      testRequest({
        stage: "prospect",
        draws: 600,
        costs: { diligence: money(5_000) },
        inputs: [...inputs(), closeProbability(0.3)],
      }),
      testPorts,
    );
    expect(prospect.contributionP50ConditionalOnClose).toBeDefined();
    // With q = 0.3 the unconditional median IS -D: that is exactly why prospects
    // must be ranked by expected contribution, not by P50.
    expect(minor(prospect.contributionP50)).toBe(-5_000n);
    expect(minor(prospect.contributionP50ConditionalOnClose ?? money(0))).toBeGreaterThan(-5_000n);
    expect(minor(prospect.contributionExpected)).toBeGreaterThan(minor(prospect.contributionP50));
  });
});

describe("peak working capital is conditional on close", () => {
  it("is not dragged toward the diligence cost by no-close draws", () => {
    // q = 0.05, so 95% of draws spend only diligence. An UNCONDITIONAL P90 would
    // sit at the diligence cost; the conditional one must reflect what the
    // operator actually has to fund when the deal does close.
    const request = testRequest({
      stage: "prospect",
      draws: 2_000,
      costs: { diligence: money(5_000) },
      inputs: [...inputs(), closeProbability(0.05)],
    });
    const result = runForecast(request, testPorts);
    expect(minor(result.peakWorkingCapitalP90)).toBeGreaterThan(500_000n);

    // Hand-built control: at q = 1 the same request funds the same launch, so the
    // conditional prospect PWC must be in the same ballpark as the committed one.
    const committedLike = runForecast(
      testRequest({ stage: "prospect", draws: 2_000, inputs: [...inputs(), closeProbability(1)] }),
      testPorts,
    );
    const ratio =
      Number(minor(result.peakWorkingCapitalP90)) / Number(minor(committedLike.peakWorkingCapitalP90));
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
  }, 60_000);
});

describe("break-even", () => {
  it("is reported as a month index inside or beyond the horizon, or not at all", () => {
    const result = runForecast(testRequest({ draws: 300 }), testPorts);
    if (result.breakEvenMonth !== undefined) {
      expect(Number.isInteger(result.breakEvenMonth)).toBe(true);
      expect(result.breakEvenMonth).toBeGreaterThanOrEqual(0);
    }
    // A launch that can never repay its costs never breaks even.
    const doomed = runForecast(
      testRequest({ draws: 100, costs: { minimumGuarantee: money(50_000_000) } }),
      testPorts,
    );
    expect(doomed.breakEvenMonth).toBeUndefined();
    expect(doomed.lossProbabilityPpm).toBe(1_000_000);
  });
});

describe("evidence widens intervals", () => {
  // Moving ONE non-dominant input (refund_rate) from A to D shifts the
  // contribution interval by a fraction of a percent, which 3,000 draws of
  // Monte Carlo noise swamps — the assertion failed on noise alone, in the
  // wrong direction. The mechanism itself is proven noise-free at the input
  // level in evidence.test.ts ("widens rate bounds as the grade falls"). What
  // belongs HERE is the end-to-end claim, measured where the signal is real:
  // weak evidence across the board must produce a visibly wider forecast.
  const gradeAll = (grade: "A" | "D"): UncertainInput[] =>
    inputs().map((i) => ({ ...i, grade }) as UncertainInput);

  it("weak evidence across every input widens P10-P90 well beyond noise", () => {
    const run = (grade: "A" | "D") =>
      runForecast(testRequest({ draws: 6_000, inputs: gradeAll(grade) }), testPorts);
    const a = run("A");
    const d = run("D");
    const widthA = minor(a.contributionP90) - minor(a.contributionP10);
    const widthD = minor(d.contributionP90) - minor(d.contributionP10);

    expect(widthD).toBeGreaterThan(widthA);
    // Not merely wider — decisively wider, so this cannot pass on sampling luck.
    expect(Number(widthD) / Number(widthA)).toBeGreaterThan(1.15);
  }, 120_000);

  it("reports each input's own grade, and the worst one for display only", () => {
    const d = runForecast(testRequest({ draws: 500, inputs: gradeAll("D") }), testPorts);
    const a = runForecast(testRequest({ draws: 500, inputs: gradeAll("A") }), testPorts);
    for (const grade of Object.values(d.inputGrades)) expect(grade).toBe("D");
    for (const grade of Object.values(a.inputGrades)) expect(grade).toBe("A");
    // The aggregate is displayed to EXPLAIN the width. It is never fed back into
    // a distribution — that circularity is the thing this design exists to avoid.
    expect(d.widestInputGrade).toBe("D");
    expect(a.widestInputGrade).toBe("A");
  });

  it("a single weak input still degrades the displayed grade to the worst one", () => {
    const mixed = runForecast(
      testRequest({ draws: 500, inputs: withGrade("refund_rate", "D") }),
      testPorts,
    );
    expect(mixed.inputGrades.refund_rate).toBe("D");
    expect(mixed.widestInputGrade).toBe("D");
  });
});

describe("sensitivity", () => {
  it("is a deterministic one-at-a-time tornado ordered by swing", () => {
    const request = testRequest({ draws: 100 });
    const a = runForecast(request, testPorts).sensitivity;
    const b = runForecast({ ...request, seed: 777, draws: 100 }, testPorts).sensitivity;
    // Deterministic: the tornado does not depend on the simulation at all.
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.length).toBeGreaterThan(0);
    for (let i = 1; i < a.length; i += 1) {
      expect(minor(a[i - 1]?.swing ?? money(0))).toBeGreaterThanOrEqual(minor(a[i]?.swing ?? money(0)));
    }
    for (const bar of a) {
      expect(minor(bar.swing)).toBeGreaterThanOrEqual(0n);
      const spread =
        minor(bar.highContribution) > minor(bar.lowContribution)
          ? minor(bar.highContribution) - minor(bar.lowContribution)
          : minor(bar.lowContribution) - minor(bar.highContribution);
      expect(bar.swing.minor).toBe(spread.toString());
    }
  });
});

describe("no NaN or Infinity anywhere", () => {
  it("survives several hundred randomised parameter sets", () => {
    const rng = createRng(31337);
    for (let trial = 0; trial < 320; trial += 1) {
      const list: UncertainInput[] = [
        {
          id: "price",
          label: "Realized price",
          kind: "pert",
          low: 1 + rng.next() * 500,
          mode: 500 + rng.next() * 4_000,
          high: 5_000 + rng.next() * 20_000,
          grade: "D",
          provenance: prov,
          domain: [0, 100_000],
        },
        {
          id: "cac",
          label: "CAC",
          kind: "lognormal",
          p50: 1 + rng.next() * 5_000,
          p90: 5_001 + rng.next() * 20_000,
          grade: "D",
          provenance: prov,
        },
        {
          id: "conversion",
          label: "Conversion",
          kind: "rate",
          mean: rng.next() < 0.1 ? 0 : rng.next(),
          grade: (["A", "B", "C", "D"] as const)[trial % 4] ?? "C",
          provenance: prov,
        },
        {
          id: "refund_rate",
          label: "Refund rate",
          kind: "rate",
          mean: rng.next() < 0.1 ? 1 : rng.next(),
          grade: "D",
          provenance: prov,
        },
        {
          id: "chargeback_rate",
          label: "Chargeback rate",
          kind: "rate",
          mean: rng.next() * 0.2,
          grade: "C",
          provenance: prov,
        },
        {
          id: "schedule_slip_days",
          label: "Slip",
          kind: "pert",
          low: 0,
          mode: rng.next() * 60,
          high: 60 + rng.next() * 200,
          grade: "D",
          provenance: prov,
          domain: [0, 365],
        },
        {
          id: "close_probability",
          label: "Close probability",
          kind: "categorical",
          options: [
            { value: 0, weight: 1 },
            { value: rng.next(), weight: 2 },
            { value: 1, weight: 1 },
          ],
          grade: "D",
          provenance: prov,
        },
      ];
      const request = testRequest({
        stage: trial % 2 === 0 ? "prospect" : "committed",
        draws: 24,
        seed: 1_000 + trial,
        inputs: list,
        costs: {
          diligence: trial % 2 === 0 ? money(Math.round(rng.next() * 50_000)) : money(0),
          monthlyMarketingSpend: money(Math.round(rng.next() * 500_000)),
        },
        funnel: { monthlyOwnedVisits: Math.round(rng.next() * 200_000) },
        asOf: ["2026-01-31", "2026-09-08", "2026-12-01"][trial % 3],
      });
      const result = runForecast(request, testPorts);
      assertFinite(result, `trial ${trial}`);
      expect(result.lossProbabilityPpm).toBeGreaterThanOrEqual(0);
      expect(result.lossProbabilityPpm).toBeLessThanOrEqual(1_000_000);
      expect(minor(result.contributionP10)).toBeLessThanOrEqual(minor(result.contributionP50));
      expect(minor(result.contributionP50)).toBeLessThanOrEqual(minor(result.contributionP90));
      expect(minor(result.peakWorkingCapitalP90)).toBeGreaterThanOrEqual(0n);
    }
  }, 120_000);
});

describe("performance", () => {
  it("runs 10,000 draws in under two seconds", () => {
    const request = testRequest({ draws: 10_000 });
    const started = Date.now();
    const result = runForecast(request, testPorts);
    const elapsed = Date.now() - started;
    expect(result.draws).toBe(10_000);
    expect(elapsed).toBeLessThan(2_000);
  }, 60_000);
});
