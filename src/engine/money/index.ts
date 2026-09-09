/**
 * Crosscourse — money primitives.
 *
 * Everything here operates on `bigint` MINOR UNITS and integer `Ppm` rates.
 * Floating point never touches a money path: there is no `number` arithmetic on
 * an amount anywhere in this file, and the only `number` values are rates,
 * which are integers by construction (`Ppm`).
 *
 * Three rules this module exists to enforce:
 *
 *  1. Rounding is EXPLICIT. A caller names the mode; there is no ambient default
 *     hidden inside an arithmetic helper other than the documented `half_up`.
 *  2. Allocation CONSERVES. A split never invents or destroys a minor unit; the
 *     residual absorbs every rounding difference, by construction.
 *  3. Nothing is CLAMPED. An over-allocation is a bug in the rule data, not
 *     something to quietly absorb with `Math.max(0, ...)`. It throws.
 *
 * Layer note: `src/engine` is pure. This module has no I/O, no framework
 * imports and no dependency outside `@/contracts`.
 */
import { PPM_ONE, ppm, require_ } from "@/contracts";
import type { Ppm, RoundingMode } from "@/contracts";

/** `PPM_ONE` as a bigint, so a rate can multiply a minor-unit amount. */
export const PPM = BigInt(PPM_ONE);

/* ------------------------------------------------------------------ guards */

/** A rate must be a safe integer number of parts-per-million. */
export function assertPpm(rate: Ppm, label = "rate"): void {
  require_(Number.isSafeInteger(rate), `${label} must be a safe integer ppm: ${rate}`);
}

/** Absolute value of a bigint, without going through `number`. */
export const absMinor = (v: bigint): bigint => (v < 0n ? -v : v);

/** Sum of minor-unit amounts. Exact; no intermediate `number`. */
export function sumMinor(parts: Iterable<bigint>): bigint {
  let total = 0n;
  for (const p of parts) total += p;
  return total;
}

/**
 * Conservation assertion. `parts` must sum EXACTLY to `total`.
 *
 * `what` names the thing being conserved so the thrown message reads as the
 * invariant that broke — `quoteSettlement` passes `"settlement"`, producing
 * "non-conserving settlement".
 */
export function conserves(total: bigint, parts: readonly bigint[], what = "allocation"): void {
  const sum = sumMinor(parts);
  require_(
    sum === total,
    `non-conserving ${what}: parts sum to ${sum}, expected ${total} (difference ${sum - total})`,
  );
}

/* ---------------------------------------------------------------- rounding */

/**
 * Apply `ratePpm` to `value` and round to a whole minor unit.
 *
 * On a NON-NEGATIVE value, `half_up` is exactly the hand-checkable formula the
 * canonical fixture documents:
 *
 *     (value * ratePpm + 500_000n) / 1_000_000n
 *
 * NEGATIVES — the explicit choice. Every mode here is computed on the MAGNITUDE
 * and the sign is reapplied afterwards, so:
 *
 *     roundByRule(-x, r, m) === -roundByRule(x, r, m)   for every x, r, m
 *
 * That is "half away from zero" for `half_up` and "truncate toward zero" for
 * `down`, NOT the arithmetic-shift reading (round half toward +infinity, floor
 * toward -infinity). The reason is a ledger rule, not taste: a refund REVERSES
 * the stored original lines. A rounding function that is not an odd function
 * makes a reversal off by one minor unit for exactly the amounts that landed on
 * a half, and a journal that does not balance is worse than a penny that
 * rounded the "wrong" way. Symmetry is the property the ledger depends on.
 *
 * A negative `ratePpm` is folded into the same sign rule, so the identity holds
 * for rates as well.
 */
export function roundByRule(value: bigint, ratePpm: Ppm, mode: RoundingMode = "half_up"): bigint {
  assertPpm(ratePpm);
  const negative = (value < 0n) !== ratePpm < 0;
  const scaled = absMinor(value) * BigInt(Math.abs(ratePpm));
  const quotient = scaled / PPM;
  const remainder = scaled % PPM;
  const twice = remainder * 2n;

  let magnitude: bigint;
  switch (mode) {
    case "down":
      magnitude = quotient;
      break;
    case "half_up":
      magnitude = twice >= PPM ? quotient + 1n : quotient;
      break;
    case "half_even":
      magnitude =
        twice > PPM
          ? quotient + 1n
          : twice < PPM
            ? quotient
            : quotient % 2n === 0n
              ? quotient
              : quotient + 1n;
      break;
    default: {
      const unreachable: never = mode;
      throw new Error(`unknown rounding mode: ${String(unreachable)}`);
    }
  }
  return negative ? -magnitude : magnitude;
}

/**
 * Readable alias for `roundByRule` at call sites that are applying a commission
 * or fee rate rather than performing a rounding decision. Defaults to `half_up`,
 * which is the mode every rule row in this build carries.
 */
export const applyRate = (value: bigint, ratePpm: Ppm, mode: RoundingMode = "half_up"): bigint =>
  roundByRule(value, ratePpm, mode);

/* -------------------------------------------------------------- ppm helpers */

/**
 * Percent -> ppm, for writing rule fixtures readably (`9.9` -> `99_000`).
 *
 * Construction-time convenience ONLY. It touches a float to parse the literal
 * and then refuses anything that is not a whole number of ppm. Never call it on
 * a money value.
 */
export function pctToPpm(percent: number): Ppm {
  require_(Number.isFinite(percent), `percent must be finite: ${percent}`);
  const scaled = Math.round(percent * 10_000);
  require_(
    Math.abs(percent * 10_000 - scaled) < 1e-6,
    `percent is not expressible in whole ppm: ${percent}`,
  );
  return ppm(scaled);
}

/** Basis points -> ppm. 1 bp = 100 ppm. */
export const bpsToPpm = (bps: number): Ppm => {
  require_(Number.isSafeInteger(bps), `bps must be an integer: ${bps}`);
  return ppm(bps * 100);
};

/** Sum a set of rates, asserting each is a valid ppm. */
export function sumPpm(rates: readonly Ppm[], label = "rate"): Ppm {
  let total = 0;
  for (const r of rates) {
    assertPpm(r, label);
    total += r;
  }
  require_(Number.isSafeInteger(total), `${label} total overflowed: ${total}`);
  return total;
}

/** The share of `whole` left after `rates` are taken, in ppm. */
export const complementPpm = (rates: readonly Ppm[]): Ppm => PPM_ONE - sumPpm(rates);

/* -------------------------------------------------------------- allocation */

export interface ResidualAllocation {
  /** One rounded amount per input share, in input order. */
  readonly parts: readonly bigint[];
  /** Everything not allocated to a share. Absorbs ALL rounding. */
  readonly residual: bigint;
}

/**
 * Split `total` across `sharesPpm`, giving the remainder to a residual holder.
 *
 * Conservation is by CONSTRUCTION, not by correction: each share is rounded
 * independently and the residual is defined as `total - sum(parts)`, so
 * `sum(parts) + residual === total` for every input, always. The residual party
 * (in settlement, the producer) therefore absorbs every rounding difference —
 * which is the documented waterfall behaviour, not an accident.
 *
 * Two things it refuses to do:
 *  - shares totalling more than 100% (`PPM_ONE`);
 *  - an allocation that OVERDRAWS, i.e. where the residual would flip sign
 *    against the total. `half_up` on shares summing to exactly 100% can overdraw
 *    by a unit on a value that lands on a half (3 split 50/50 rounds to 2 + 2).
 *    That is a rule-data problem, and it throws rather than clamping.
 *
 * `down` is the default because it can never overdraw when the shares are valid.
 */
export function allocateResidual(
  total: bigint,
  sharesPpm: readonly Ppm[],
  mode: RoundingMode = "down",
): ResidualAllocation {
  const totalPpm = sumPpm(sharesPpm, "share");
  for (const share of sharesPpm) {
    require_(share >= 0, `share ppm must be non-negative: ${share}`);
  }
  require_(
    totalPpm <= PPM_ONE,
    `share ppm total ${totalPpm} exceeds ${PPM_ONE} (100%)`,
  );

  const parts = sharesPpm.map((share) => roundByRule(total, share, mode));
  const residual = total - sumMinor(parts);

  if (total >= 0n) {
    require_(residual >= 0n, `allocation overdrew ${total}: shares consumed ${sumMinor(parts)}`);
  } else {
    require_(residual <= 0n, `allocation overdrew ${total}: shares consumed ${sumMinor(parts)}`);
  }

  conserves(total, [...parts, residual], "allocation");
  return { parts, residual };
}
