/**
 * Money primitive tests.
 *
 * The randomised cases use a DETERMINISTIC LCG with a fixed seed. A test that
 * seeds itself from the clock reports a different failure every run and can
 * never be reproduced from the log; this one fails identically forever.
 */
import { describe, expect, it } from "vitest";
import { PPM_ONE } from "@/contracts";
import {
  absMinor,
  allocateResidual,
  applyRate,
  bpsToPpm,
  complementPpm,
  conserves,
  pctToPpm,
  roundByRule,
  sumMinor,
  sumPpm,
} from "@/engine/money";

/** Fixed forever. Reproducibility is the whole point of using an LCG. */
const CANONICAL_LCG_SEED = 20_260_908;

/** Deterministic 32-bit LCG (Numerical Recipes constants). No clock, no seed drift. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s;
  };
}

/** The hand-checkable half-up formula the canonical fixture documents. */
const halfUp = (x: bigint, ppm: bigint): bigint => (x * ppm + 500_000n) / 1_000_000n;

describe("roundByRule", () => {
  it("matches the documented half-up formula on non-negative values", () => {
    expect(roundByRule(10_000n, 99_000, "half_up")).toBe(halfUp(10_000n, 99_000n));
    expect(roundByRule(10_000n, 99_000, "half_up")).toBe(990n);
    expect(roundByRule(8_910n, 400_000, "half_up")).toBe(3_564n);
    expect(roundByRule(5_346n, 600_000, "half_up")).toBe(3_208n);
  });

  it("distinguishes the three modes on an exact half", () => {
    // 1 * 50% = 0.5
    expect(roundByRule(1n, 500_000, "half_up")).toBe(1n);
    expect(roundByRule(1n, 500_000, "half_even")).toBe(0n); // quotient 0 is even
    expect(roundByRule(1n, 500_000, "down")).toBe(0n);
    // 3 * 50% = 1.5
    expect(roundByRule(3n, 500_000, "half_up")).toBe(2n);
    expect(roundByRule(3n, 500_000, "half_even")).toBe(2n); // quotient 1 is odd -> up
    expect(roundByRule(3n, 500_000, "down")).toBe(1n);
    // 5 * 50% = 2.5
    expect(roundByRule(5n, 500_000, "half_even")).toBe(2n); // quotient 2 is even -> stays
  });

  it("is an ODD function: reversing a line is exact", () => {
    const modes = ["half_up", "half_even", "down"] as const;
    const next = lcg(20_260_908);
    for (let i = 0; i < 500; i += 1) {
      const value = BigInt(next() % 1_000_000);
      const rate = next() % (PPM_ONE + 1);
      for (const mode of modes) {
        expect(roundByRule(-value, rate, mode)).toBe(-roundByRule(value, rate, mode));
      }
    }
    // The specific negative cases, spelled out.
    expect(roundByRule(-1n, 500_000, "half_up")).toBe(-1n); // away from zero, not floor
    expect(roundByRule(-3n, 500_000, "down")).toBe(-1n); // truncation, not floor
    expect(roundByRule(-10_000n, 99_000, "half_up")).toBe(-990n);
  });

  it("folds a negative rate into the same sign rule", () => {
    expect(roundByRule(10_000n, -99_000, "half_up")).toBe(-990n);
    expect(roundByRule(-10_000n, -99_000, "half_up")).toBe(990n);
  });

  it("loses no precision above Number.MAX_SAFE_INTEGER", () => {
    const huge = 12_345_678_901_234_567_890n;
    expect(roundByRule(huge, 99_000, "half_up")).toBe(halfUp(huge, 99_000n));
    // The float route would have been wrong; prove the bigint route is not.
    expect(roundByRule(huge, PPM_ONE, "half_up")).toBe(huge);
    expect(roundByRule(huge, 0, "half_up")).toBe(0n);
  });

  it("rejects a non-integer rate", () => {
    expect(() => roundByRule(100n, 12.5, "half_up")).toThrow(/safe integer ppm/);
  });

  it("applyRate is roundByRule with the half-up default", () => {
    expect(applyRate(8_910n, 400_000)).toBe(roundByRule(8_910n, 400_000, "half_up"));
  });
});

describe("ppm helpers", () => {
  it("converts percent and basis points to whole ppm", () => {
    expect(pctToPpm(9.9)).toBe(99_000);
    expect(pctToPpm(40)).toBe(400_000);
    expect(pctToPpm(100)).toBe(PPM_ONE);
    expect(bpsToPpm(990)).toBe(99_000);
  });

  it("refuses a percent that is not expressible in whole ppm", () => {
    expect(() => pctToPpm(0.00001)).toThrow(/whole ppm/);
  });

  it("sums and complements rates", () => {
    expect(sumPpm([400_000, 100_000])).toBe(500_000);
    expect(complementPpm([600_000])).toBe(400_000);
  });
});

describe("conserves", () => {
  it("passes on an exact decomposition and names what broke otherwise", () => {
    expect(() => conserves(10_000n, [990n, 100n, 3_564n, 3_208n, 2_138n])).not.toThrow();
    expect(() => conserves(10_000n, [990n, 100n], "settlement")).toThrow(
      /non-conserving settlement/,
    );
  });

  it("sums exactly, including negatives", () => {
    expect(sumMinor([3_208n, -3_208n])).toBe(0n);
    expect(absMinor(-7n)).toBe(7n);
  });
});

describe("allocateResidual", () => {
  it("gives the residual every rounding difference", () => {
    const { parts, residual } = allocateResidual(5_346n, [600_000], "half_up");
    expect(parts).toEqual([3_208n]);
    expect(residual).toBe(2_138n);
  });

  it("conserves the total for many deterministic random inputs", () => {
    const next = lcg(CANONICAL_LCG_SEED);
    for (let i = 0; i < 3_000; i += 1) {
      const magnitude = BigInt(next() % 5_000_000);
      const total = next() % 2 === 0 ? magnitude : -magnitude;
      const shareCount = (next() % 4) + 1;

      const shares: number[] = [];
      // Annotated: PPM_ONE is a literal type, and `let budget = PPM_ONE`
      // would narrow to 1000000 and make every comparison below unreachable.
      let budget: number = PPM_ONE;
      for (let s = 0; s < shareCount; s += 1) {
        const share = budget === 0 ? 0 : next() % (budget + 1);
        shares.push(share);
        budget -= share;
      }

      const { parts, residual } = allocateResidual(total, shares, "down");
      expect(sumMinor([...parts, residual])).toBe(total);
      // Truncation can never overdraw, so the residual keeps the total's sign.
      if (total >= 0n) expect(residual >= 0n).toBe(true);
      else expect(residual <= 0n).toBe(true);
    }
  });

  it("conserves under half-up too, and the residual absorbs the difference", () => {
    const next = lcg(CANONICAL_LCG_SEED + 1);
    let checked = 0;
    for (let i = 0; i < 2_000; i += 1) {
      const total = BigInt(next() % 1_000_000);
      // Leave a little headroom so half-up cannot overdraw a degenerate split.
      const a = next() % 400_000;
      const b = next() % 400_000;
      const { parts, residual } = allocateResidual(total, [a, b], "half_up");
      expect(sumMinor([...parts, residual])).toBe(total);
      expect(residual >= 0n).toBe(true);
      checked += 1;
    }
    expect(checked).toBe(2_000);
  });

  it("refuses shares totalling more than 100%", () => {
    expect(() => allocateResidual(1_000n, [600_000, 600_000])).toThrow(/exceeds 1000000/);
  });

  it("refuses a negative share", () => {
    expect(() => allocateResidual(1_000n, [-1])).toThrow(/non-negative/);
  });

  it("throws rather than clamping when half-up overdraws", () => {
    // 3 split 50/50 half-up is 2 + 2 = 4. That is bad rule data, not something
    // to absorb quietly into a negative residual.
    expect(() => allocateResidual(3n, [500_000, 500_000], "half_up")).toThrow(/overdrew/);
    // The same split truncated is fine and the residual takes the odd unit.
    expect(allocateResidual(3n, [500_000, 500_000], "down")).toEqual({
      parts: [1n, 1n],
      residual: 1n,
    });
  });

  it("handles the empty split by giving everything to the residual", () => {
    expect(allocateResidual(2_138n, [])).toEqual({ parts: [], residual: 2_138n });
  });
});
