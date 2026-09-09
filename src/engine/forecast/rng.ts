/**
 * Deterministic RNG for the forecast engine.
 *
 * Pure TypeScript, zero dependencies, and deliberately boring: a 32-bit linear
 * congruential generator with the Numerical Recipes constants.
 *
 *   x_{n+1} = (1664525 * x_n + 1013904223) mod 2^32
 *   u_n     = (x_n + 0.5) / 2^32
 *
 * The seed is a persisted uint32, so the SAME SEED PRODUCES IDENTICAL OUTPUT
 * FOREVER. That is a contract, not an implementation detail: a frozen forecast
 * snapshot is only reproducible if this stream never changes. Do not "upgrade"
 * this to a better generator; doing so silently invalidates every stored digest.
 *
 * `u_n` is drawn from the half-open interval (0, 1): the +0.5 offset guarantees
 * it is never exactly 0 and never exactly 1, so `Math.log(u)` and `1/u` are
 * always finite. Several samplers below rely on that.
 */

/** Multiplier and increment are frozen. Changing either breaks every snapshot. */
const LCG_A = 1664525;
const LCG_C = 1013904223;
const TWO_32 = 4294967296;

export interface Rng {
  /** The uint32 seed this stream was created from. */
  readonly seed: number;
  /** Advance the stream and return the new state as a uint32. */
  nextUint32(): number;
  /** Advance the stream and return u in (0, 1). */
  next(): number;
  /** Reset to the original seed. Used by the tornado to replay a stream. */
  reset(): void;
}

/**
 * Normalise any number to the persisted uint32 seed space. Non-integers and
 * negatives are folded rather than rejected so a caller cannot accidentally
 * produce a NaN state, which would poison every downstream draw silently.
 */
export function toSeed(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.trunc(value) >>> 0;
}

export function createRng(seed: number): Rng {
  const initial = toSeed(seed);
  let state = initial;
  return {
    seed: initial,
    nextUint32(): number {
      state = (Math.imul(LCG_A, state) + LCG_C) >>> 0;
      return state;
    },
    next(): number {
      state = (Math.imul(LCG_A, state) + LCG_C) >>> 0;
      return (state + 0.5) / TWO_32;
    },
    reset(): void {
      state = initial;
    },
  };
}

/**
 * Derive an independent-looking child seed from a parent seed and a label.
 * Used to keep the sensitivity tornado from consuming the main draw stream.
 * Deterministic: same (seed, label) always yields the same child seed.
 */
export function deriveSeed(seed: number, label: string): number {
  let h = toSeed(seed) ^ 0x9e3779b9;
  for (let i = 0; i < label.length; i += 1) {
    h = (Math.imul(h ^ label.charCodeAt(i), 0x85ebca6b) + LCG_C) >>> 0;
  }
  return h >>> 0;
}
