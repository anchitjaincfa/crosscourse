/**
 * Regression: binomial() used to hang forever on a very small success rate.
 *
 * `Math.log(1 - q)` returns exactly 0 once q drops below ~1.1e-16, because
 * `1 - q` rounds to 1.0 in float64. The geometric-skipping step is then
 * `1 + Math.floor(Math.log(u) / 0)` = -Infinity, so the loop index never
 * advances past `trials` and the function never returns.
 *
 * This is reachable in production, not just in theory: a Beta-distributed
 * conversion or refund rate whose evidence grade is D (kappa = 12) and whose
 * mean is near zero produces exactly such a q. The failure mode is a hung
 * build with no error message, which is how it was found.
 */
import { describe, expect, it } from "vitest";
import { binomial } from "./distributions";
import { createRng } from "./rng";

const withTimeout = <T,>(label: string, fn: () => T): T => {
  const started = Date.now();
  const value = fn();
  const elapsed = Date.now() - started;
  expect(elapsed, `${label} took ${elapsed}ms — it should be immediate`).toBeLessThan(2000);
  return value;
};

describe("binomial does not hang on underflowing success rates", () => {
  const rates = [1e-14, 1e-16, 1e-17, 1e-18, 1e-30, 1e-300, Number.MIN_VALUE];

  for (const p of rates) {
    it(`terminates for p = ${p}`, () => {
      const rng = createRng(20260908);
      const k = withTimeout(`binomial(1e6, ${p})`, () => binomial(rng, 1_000_000, p));
      expect(Number.isFinite(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1_000_000);
    });

    it(`terminates for the mirrored rate p = ${1 - p}`, () => {
      const rng = createRng(20260908);
      const k = withTimeout(`binomial(1e6, ${1 - p})`, () => binomial(rng, 1_000_000, 1 - p));
      expect(Number.isFinite(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(1_000_000);
    });
  }

  it("proves the arithmetic that caused the hang", () => {
    // The exact condition. If this ever stops being true, the guard can go.
    expect(1 - 1e-18).toBe(1);
    expect(Math.log(1 - 1e-18)).toBe(0);
    expect(Math.log1p(-1e-18)).toBeLessThan(0);
  });

  it("still returns sane counts at ordinary rates", () => {
    const rng = createRng(7);
    const k = binomial(rng, 10_000, 0.25);
    expect(k).toBeGreaterThan(2_000);
    expect(k).toBeLessThan(3_000);
  });
});
