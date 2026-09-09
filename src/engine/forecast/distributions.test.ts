import { describe, expect, it } from "vitest";
import {
  bernoulli,
  beta,
  betaAB,
  binomial,
  categorical,
  categoricalMean,
  gamma,
  lognormal,
  lognormalParams,
  normal,
  pert,
  poisson,
} from "./distributions";
import { createRng } from "./rng";

const finite = (v: number) => Number.isFinite(v);

describe("degenerate distributions", () => {
  it("beta with mean 0 or 1 returns the constant, never NaN", () => {
    const rng = createRng(11);
    for (let i = 0; i < 500; i += 1) {
      expect(beta(rng, 0, 40)).toBe(0);
      expect(beta(rng, 1, 40)).toBe(1);
    }
  });

  it("beta with a degenerate kappa falls back to the mean", () => {
    const rng = createRng(12);
    expect(beta(rng, 0.3, 0)).toBe(0.3);
    expect(beta(rng, 0.3, Number.NaN)).toBe(0.3);
  });

  it("pert with l == m == h returns the constant", () => {
    const rng = createRng(13);
    for (let i = 0; i < 200; i += 1) expect(pert(rng, 7, 7, 7)).toBe(7);
  });

  it("pert with l == h returns the constant even if the mode disagrees", () => {
    const rng = createRng(14);
    expect(pert(rng, 3, 9, 3)).toBe(3);
  });

  it("lognormal with p90 == p50 returns the constant", () => {
    const rng = createRng(15);
    for (let i = 0; i < 200; i += 1) expect(lognormal(rng, 1200, 1200)).toBe(1200);
  });

  it("lognormal rejects p50 <= 0 and p90 < p50", () => {
    expect(() => lognormalParams(0, 10)).toThrow();
    expect(() => lognormalParams(-1, 10)).toThrow();
    expect(() => lognormalParams(10, 9)).toThrow();
    const rng = createRng(16);
    expect(() => lognormal(rng, 0, 5)).toThrow();
  });
});

describe("samplers stay finite and in range", () => {
  it("never produces NaN across a wide parameter sweep", () => {
    const rng = createRng(2026);
    for (let i = 0; i < 3000; i += 1) {
      const m = rng.next();
      const kappa = [12, 40, 120, 400][i % 4] ?? 40;
      const b = beta(rng, m, kappa);
      expect(finite(b)).toBe(true);
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);

      const lo = rng.next() * 10;
      const hi = lo + rng.next() * 10;
      const mode = lo + (hi - lo) * rng.next();
      const p = pert(rng, lo, mode, hi);
      expect(finite(p)).toBe(true);
      expect(p).toBeGreaterThanOrEqual(lo - 1e-9);
      expect(p).toBeLessThanOrEqual(hi + 1e-9);

      expect(finite(normal(rng))).toBe(true);
      expect(finite(gamma(rng, rng.next() * 5))).toBe(true);
      expect(finite(betaAB(rng, rng.next() * 3, rng.next() * 3))).toBe(true);
    }
  });

  it("binomial never exceeds n and respects the boundaries", () => {
    const rng = createRng(31);
    for (let i = 0; i < 2000; i += 1) {
      const n = Math.floor(rng.next() * 5000);
      const p = rng.next();
      const k = binomial(rng, n, p);
      expect(Number.isInteger(k)).toBe(true);
      expect(k).toBeGreaterThanOrEqual(0);
      expect(k).toBeLessThanOrEqual(n);
    }
    expect(binomial(rng, 100, 0)).toBe(0);
    expect(binomial(rng, 100, 1)).toBe(100);
    expect(binomial(rng, 0, 0.5)).toBe(0);
  });

  it("binomial is roughly unbiased in both regimes", () => {
    const rng = createRng(32);
    let small = 0;
    let large = 0;
    const trials = 3000;
    for (let i = 0; i < trials; i += 1) {
      small += binomial(rng, 200, 0.05);
      large += binomial(rng, 5000, 0.4);
    }
    expect(small / trials).toBeGreaterThan(9);
    expect(small / trials).toBeLessThan(11);
    expect(large / trials).toBeGreaterThan(1940);
    expect(large / trials).toBeLessThan(2060);
  });

  it("poisson is non-negative and roughly unbiased in both regimes", () => {
    const rng = createRng(33);
    let small = 0;
    let large = 0;
    const trials = 4000;
    for (let i = 0; i < trials; i += 1) {
      const a = poisson(rng, 4.3);
      const b = poisson(rng, 900);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBeGreaterThanOrEqual(0);
      small += a;
      large += b;
    }
    expect(small / trials).toBeGreaterThan(4.0);
    expect(small / trials).toBeLessThan(4.6);
    expect(large / trials).toBeGreaterThan(880);
    expect(large / trials).toBeLessThan(920);
    expect(poisson(rng, 0)).toBe(0);
    expect(poisson(rng, -5)).toBe(0);
  });

  it("bernoulli and categorical are driven only by the stream", () => {
    const rng = createRng(34);
    expect(bernoulli(rng, 0)).toBe(0);
    expect(bernoulli(rng, 1)).toBe(1);
    const options = [
      { value: 10, weight: 1 },
      { value: 20, weight: 3 },
    ];
    expect(categoricalMean(options)).toBeCloseTo(17.5, 10);
    let sum = 0;
    for (let i = 0; i < 4000; i += 1) {
      const v = categorical(rng, options);
      expect(v === 10 || v === 20).toBe(true);
      sum += v;
    }
    expect(sum / 4000).toBeGreaterThan(16.5);
    expect(sum / 4000).toBeLessThan(18.5);
    expect(categorical(rng, [])).toBe(0);
    expect(categorical(rng, [{ value: 5, weight: 0 }])).toBe(5);
  });

  it("is reproducible for a fixed seed", () => {
    const run = () => {
      const rng = createRng(777);
      return [beta(rng, 0.3, 40), pert(rng, 1, 2, 5), lognormal(rng, 100, 250), poisson(rng, 50), binomial(rng, 900, 0.3)];
    };
    expect(run()).toEqual(run());
  });
});
