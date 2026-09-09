/**
 * Samplers for the forecast engine. Every one of them is driven ONLY by the
 * LCG stream in `./rng`, so the whole simulation is reproducible from a seed.
 *
 * Degenerate cases are handled explicitly rather than defended against with a
 * clamp. A Beta with mean 0 is the constant 0; a PERT with low == mode == high
 * is that constant; a lognormal with p90 == p50 is the constant p50. Returning
 * the constant is correct AND keeps NaN out of the result, which is the failure
 * mode these cases previously produced.
 */
import type { Rng } from "./rng";

/** z such that Phi(z) = 0.9. Frozen: it also defines the lognormal sigma. */
export const Z90 = 1.281551565545;

/* ------------------------------------------------------------------ normal */

/**
 * Standard normal via Box-Muller. Both variates are computed but only one is
 * returned: caching the second would make the stream position depend on call
 * history, which is a determinism hazard across refactors.
 */
export function normal(rng: Rng): number {
  const u1 = rng.next();
  const u2 = rng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/* ------------------------------------------------------------- log-gamma */

const LANCZOS = [
  676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
];

/** Lanczos approximation. Used by the Poisson rejection sampler only. */
export function logGamma(x: number): number {
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const z = x - 1;
  let a = 0.99999999999980993;
  for (let i = 0; i < LANCZOS.length; i += 1) a += (LANCZOS[i] ?? 0) / (z + i + 1);
  const t = z + LANCZOS.length - 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
}

/* ------------------------------------------------------------------- gamma */

/** Marsaglia-Tsang gamma with shape boosting for shape < 1. Scale is 1. */
export function gamma(rng: Rng, shape: number): number {
  if (!Number.isFinite(shape) || shape <= 0) return 0;
  if (shape < 1) {
    const g = gamma(rng, shape + 1);
    return g * Math.pow(rng.next(), 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x = 0;
    let v = 0;
    do {
      x = normal(rng);
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng.next();
    const x2 = x * x;
    if (u < 1 - 0.0331 * x2 * x2) return d * v;
    if (Math.log(u) < 0.5 * x2 + d * (1 - v + Math.log(v))) return d * v;
  }
}

/* -------------------------------------------------------------------- beta */

/** Beta(alpha, beta) via two gammas. Returns 0.5 if both shapes vanish. */
export function betaAB(rng: Rng, alpha: number, beta: number): number {
  if (!(alpha > 0) && !(beta > 0)) return 0.5;
  if (!(alpha > 0)) return 0;
  if (!(beta > 0)) return 1;
  const x = gamma(rng, alpha);
  const y = gamma(rng, beta);
  const s = x + y;
  // Both gammas can underflow to 0 for tiny shapes; fall back to the mean.
  if (!(s > 0) || !Number.isFinite(s)) return alpha / (alpha + beta);
  return x / s;
}

/**
 * Beta parameterised by mean and concentration kappa (alpha + beta).
 *
 * DEGENERATE CASES ARE THE POINT: an input whose mean is 0 or 1 is a certainty,
 * not a distribution, and must return the constant. Sampling Beta(0, kappa)
 * instead yields NaN and poisons every derived percentile.
 */
export function beta(rng: Rng, mean: number, kappa: number): number {
  if (!Number.isFinite(mean)) return 0;
  if (mean <= 0) return 0;
  if (mean >= 1) return 1;
  if (!Number.isFinite(kappa) || kappa <= 0) return mean;
  return betaAB(rng, mean * kappa, (1 - mean) * kappa);
}

/* -------------------------------------------------------------------- PERT */

/**
 * Standard PERT: Z ~ Beta(1 + 4(m-l)/(h-l), 1 + 4(h-m)/(h-l)) scaled to [l, h].
 * l == m == h and l == h both return the constant.
 */
export function pert(rng: Rng, low: number, mode: number, high: number): number {
  if (!Number.isFinite(low) || !Number.isFinite(mode) || !Number.isFinite(high)) return 0;
  const l = Math.min(low, high);
  const h = Math.max(low, high);
  const span = h - l;
  if (span <= 0) return l;
  const m = Math.min(Math.max(mode, l), h);
  const a = 1 + (4 * (m - l)) / span;
  const b = 1 + (4 * (h - m)) / span;
  return l + span * betaAB(rng, a, b);
}

/* --------------------------------------------------------------- lognormal */

/**
 * Lognormal specified by its median and 90th percentile.
 *   mu    = ln(p50)
 *   sigma = (ln(p90) - ln(p50)) / 1.281551565545
 * REQUIRES p50 > 0 and p90 >= p50. Anything else is a malformed input, not a
 * value to clamp: it throws so the bad assumption surfaces at the source.
 */
export function lognormalParams(p50: number, p90: number): { mu: number; sigma: number } {
  if (!(Number.isFinite(p50) && p50 > 0)) {
    throw new Error(`lognormal requires p50 > 0, received ${p50}`);
  }
  if (!(Number.isFinite(p90) && p90 >= p50)) {
    throw new Error(`lognormal requires p90 >= p50, received p90=${p90} p50=${p50}`);
  }
  return { mu: Math.log(p50), sigma: (Math.log(p90) - Math.log(p50)) / Z90 };
}

export function lognormal(rng: Rng, p50: number, p90: number): number {
  const { mu, sigma } = lognormalParams(p50, p90);
  if (sigma === 0) return p50;
  return Math.exp(mu + sigma * normal(rng));
}

/* ------------------------------------------------------------- categorical */

export interface CategoricalOption {
  readonly value: number;
  readonly weight: number;
}

export function categorical(rng: Rng, options: readonly CategoricalOption[]): number {
  if (options.length === 0) return 0;
  let total = 0;
  for (const o of options) if (Number.isFinite(o.weight) && o.weight > 0) total += o.weight;
  const first = options[0];
  if (total <= 0) return first ? first.value : 0;
  let u = rng.next() * total;
  for (const o of options) {
    if (!(Number.isFinite(o.weight) && o.weight > 0)) continue;
    u -= o.weight;
    if (u <= 0) return o.value;
  }
  const last = options[options.length - 1];
  return last ? last.value : 0;
}

/** Probability-weighted mean. Used as the deterministic central value. */
export function categoricalMean(options: readonly CategoricalOption[]): number {
  let total = 0;
  let acc = 0;
  for (const o of options) {
    if (!(Number.isFinite(o.weight) && o.weight > 0)) continue;
    total += o.weight;
    acc += o.weight * o.value;
  }
  if (total <= 0) {
    const first = options[0];
    return first ? first.value : 0;
  }
  return acc / total;
}

/* ------------------------------------------------------------------ counts */

export function bernoulli(rng: Rng, p: number): 0 | 1 {
  if (!Number.isFinite(p) || p <= 0) return 0;
  if (p >= 1) return 1;
  return rng.next() < p ? 1 : 0;
}

/**
 * Binomial(n, p).
 *
 * Exact inversion while the expected count is small; a continuity-corrected
 * normal approximation once n*p*(1-p) is large, because the exact path is O(np)
 * and the simulation runs it millions of times. The result is ALWAYS clamped to
 * [0, n]: downstream code relies on "refunds never exceed orders" as a hard
 * invariant, not as a statistical tendency.
 */
export function binomial(rng: Rng, n: number, p: number): number {
  const trials = Math.max(0, Math.floor(n));
  if (trials === 0) return 0;
  if (!Number.isFinite(p) || p <= 0) return 0;
  if (p >= 1) return trials;

  const q = Math.min(p, 1 - p);
  if (trials * q < 30) {
    // Geometric skipping on the smaller tail, then mirror. Expected iterations
    // are n*q, NOT n: a per-trial loop here would make a 1e6-visit month with a
    // 1e-5 conversion rate cost a million random draws.
    // log1p(-q), NOT log(1 - q). Once q falls below ~1.1e-16, `1 - q` rounds to
    // exactly 1.0 and log() returns 0 — which makes the step below -Infinity and
    // this loop never terminate. A Beta-distributed rate with a D-grade evidence
    // kappa can absolutely produce a q that small, so this was a real hang, not a
    // theoretical one. log1p keeps full precision near zero.
    const logq = Math.log1p(-q);
    if (!(logq < 0)) {
      // q underflowed even log1p. Expected successes are indistinguishable from
      // zero; mirror the same way the main path would.
      return q === p ? 0 : trials;
    }
    let k = 0;
    let i = -1;
    for (;;) {
      i += 1 + Math.floor(Math.log(rng.next()) / logq);
      if (i >= trials) break;
      k += 1;
    }
    const out = q === p ? k : trials - k;
    return Math.min(trials, Math.max(0, out));
  }
  const mean = trials * p;
  const sd = Math.sqrt(trials * p * (1 - p));
  const k = Math.round(mean + sd * normal(rng));
  return Math.min(trials, Math.max(0, k));
}

/**
 * Poisson(lambda). Knuth for small lambda, Hormann's PTRS transformed-rejection
 * for large. Paid orders are Poisson, NOT floor(spend / CAC): flooring a mean
 * biases order counts downward on every low-volume month, which then biases
 * contribution downward in exactly the cases the operator cares most about.
 */
export function poisson(rng: Rng, lambda: number): number {
  if (!Number.isFinite(lambda) || lambda <= 0) return 0;
  if (lambda < 30) {
    const limit = Math.exp(-lambda);
    let k = 0;
    let prod = rng.next();
    while (prod > limit) {
      k += 1;
      prod *= rng.next();
      if (k > 1000 + 20 * lambda) break;
    }
    return k;
  }
  const b = 0.931 + 2.53 * Math.sqrt(lambda);
  const a = -0.059 + 0.02483 * b;
  const invAlpha = 1.1239 + 1.1328 / (b - 3.4);
  const vr = 0.9277 - 3.6224 / (b - 2);
  const logLambda = Math.log(lambda);
  for (let guard = 0; guard < 1000; guard += 1) {
    const u = rng.next() - 0.5;
    const v = rng.next();
    const us = 0.5 - Math.abs(u);
    const k = Math.floor(((2 * a) / us + b) * u + lambda + 0.43);
    if (us >= 0.07 && v <= vr) return k;
    if (k < 0) continue;
    if (us < 0.013 && v > us) continue;
    if (Math.log((v * invAlpha) / (a / (us * us) + b)) <= -lambda + k * logLambda - logGamma(k + 1)) {
      return k;
    }
  }
  return Math.max(0, Math.round(lambda));
}
