/**
 * Withholding arithmetic.
 *
 * CROSSCOURSE MAKES NO TAX DETERMINATION. There is no rate table here, no
 * treaty logic, no residency test and no country switch. There is one operator-
 * DECLARED rate in integer parts-per-million, one declared basis, and one
 * multiplication that the counterparty can redo on paper:
 *
 *     amount = floor( basis_minor x declaredRatePpm / 1_000_000 )
 *
 * Every step is `bigint` on minor units. Floating point never touches this
 * path: `0.1 * 3` is not `0.3` in IEEE-754, and a statement that is a cent out
 * is a statement a counterparty stops trusting.
 *
 * BigInt division truncates toward zero, which for a non-negative basis is a
 * floor. That direction is deliberate: rounding a declared deduction UP would
 * mean withholding money the operator never declared.
 */
import {
  PPM_ONE,
  money,
  ppm,
  require_,
  toMinor,
  type Money,
  type Ppm,
} from "@/contracts";

/** The declared deduction, with every term of the calculation kept visible. */
export interface WithholdingCalculation {
  /** What the rate was applied to. Gross earned less refunds reversed. */
  readonly basis: Money;
  /** Operator-declared. Not derived from any tax rule, because there is none. */
  readonly declaredRatePpm: Ppm;
  /** Free-text description of the basis, exactly as the operator declared it. */
  readonly declaredBasis: string;
  readonly amount: Money;
  readonly netAfterWithholding: Money;
  /** The arithmetic, rendered so a counterparty can check it by hand. */
  readonly formula: string;
}

/**
 * `basis x ratePpm / 1e6`, truncated toward zero, in minor units.
 *
 * Throws on a non-integer or negative rate: a withholding rate that is not an
 * integer number of ppm is a bug in the caller, and clamping it would hide that.
 */
export function withholdingAmount(basis: Money, declaredRatePpm: Ppm): Money {
  const rate = ppm(declaredRatePpm);
  require_(rate >= 0, `declared withholding rate must not be negative: ${rate}`);
  const product = toMinor(basis) * BigInt(rate);
  return money(product / BigInt(PPM_ONE), basis.currency);
}

export function calculateWithholding(
  basis: Money,
  declaredRatePpm: Ppm,
  declaredBasis = "Gross earned less refunds reversed",
): WithholdingCalculation {
  const amount = withholdingAmount(basis, declaredRatePpm);
  const net = money(toMinor(basis) - toMinor(amount), basis.currency);
  return {
    basis,
    declaredRatePpm: ppm(declaredRatePpm),
    declaredBasis,
    amount,
    netAfterWithholding: net,
    formula:
      `${basis.minor} minor x ${declaredRatePpm} ppm / ${PPM_ONE} = ${amount.minor} minor ` +
      `(truncated toward zero)`,
  };
}

/**
 * The reverse check: what rate does a stored withholding amount imply?
 *
 * Used only to let a counterparty verify a figure whose declaration event they
 * cannot read (`withholding_declared` sits behind `ledger.read`, which is an
 * operator capability). It is a CHECK, never an input to a payment: returns
 * null on a zero basis rather than dividing by zero or inventing a rate.
 */
export function effectiveRatePpm(basis: Money, amount: Money): Ppm | null {
  const b = toMinor(basis);
  if (b === 0n) return null;
  const scaled = (toMinor(amount) * BigInt(PPM_ONE)) / b;
  const asNumber = Number(scaled);
  return Number.isSafeInteger(asNumber) ? asNumber : null;
}

/**
 * Parses an operator-typed rate. Accepts integer ppm only; anything else is
 * rejected rather than coerced, because a silently coerced tax rate is exactly
 * the kind of number that ends up on a statement.
 */
export function parseDeclaredRatePpm(raw: string | null | undefined): Ppm | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === "" || !/^\d{1,7}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (value > PPM_ONE) return null;
  return ppm(value);
}
