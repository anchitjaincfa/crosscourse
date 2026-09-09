/**
 * Crosscourse — primitive vocabulary.
 *
 * FROZEN in Wave 0. Nothing outside src/contracts may redefine these.
 *
 * Money discipline (non-negotiable):
 *   - At persistence and API boundaries money is `{ currency, minor }` where
 *     `minor` is a DECIMAL STRING of minor units ("1999" = $19.99).
 *   - Inside src/engine money is `bigint` minor units.
 *   - Rates are integer parts-per-million (`Ppm`). 600_000 ppm = 60%.
 *   - Floating point never touches a money path.
 */

/** Branded id, so a Course id can never be passed where an Edition id is wanted. */
export type Id<K extends string> = string & { readonly __kind: K };

export const asId = <K extends string>(v: string): Id<K> => v as Id<K>;

/** Calendar date, `YYYY-MM-DD`. Use for terms, effective dating, horizons. */
export type ISODate = string & { readonly __iso: "date" };
/** Instant, RFC3339 UTC, `YYYY-MM-DDTHH:MM:SS.sssZ`. Use for occurrences/evaluations. */
export type ISOInstant = string & { readonly __iso: "instant" };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export function isoDate(v: string): ISODate {
  if (!DATE_RE.test(v)) throw new TypeError(`not an ISODate: ${v}`);
  return v as ISODate;
}
export function isoInstant(v: string): ISOInstant {
  if (!INSTANT_RE.test(v)) throw new TypeError(`not an ISOInstant: ${v}`);
  return v as ISOInstant;
}
/** The calendar date an instant falls on (UTC). */
export const instantDate = (t: ISOInstant): ISODate => t.slice(0, 10) as ISODate;

/** Integer parts-per-million. 1_000_000 ppm = 100%. */
export type Ppm = number;
export const PPM_ONE = 1_000_000 as const;

export function ppm(v: number): Ppm {
  if (!Number.isInteger(v)) throw new TypeError(`ppm must be an integer: ${v}`);
  return v;
}
export const ppmToPercent = (p: Ppm): number => p / 10_000;

/**
 * The reporting currency. Round 4 scoped this demo to a single reporting
 * currency: there is no operative FX conversion anywhere in the ledger.
 */
export const REPORTING_CURRENCY = "USD" as const;

export type Money = { readonly currency: string; readonly minor: string };

const MINOR_RE = /^-?\d+$/;

export function money(minor: bigint | string | number, currency: string = REPORTING_CURRENCY): Money {
  if (typeof minor === "number") {
    if (!Number.isInteger(minor)) throw new TypeError(`money minor must be an integer: ${minor}`);
    return { currency, minor: String(minor) };
  }
  const s = typeof minor === "bigint" ? minor.toString() : minor;
  if (!MINOR_RE.test(s)) throw new TypeError(`money minor must be a decimal integer string: ${s}`);
  return { currency, minor: s };
}
export const ZERO: Money = { currency: REPORTING_CURRENCY, minor: "0" };

/** Boundary -> engine. */
export const toMinor = (m: Money): bigint => BigInt(m.minor);
/** Engine -> boundary. */
export const fromMinor = (v: bigint, currency: string = REPORTING_CURRENCY): Money => money(v, currency);

export function sameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) {
    throw new TypeError(`currency mismatch: ${a.currency} vs ${b.currency}`);
  }
}
export function addMoney(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(toMinor(a) + toMinor(b), a.currency);
}
export function subMoney(a: Money, b: Money): Money {
  sameCurrency(a, b);
  return money(toMinor(a) - toMinor(b), a.currency);
}
export function negateMoney(a: Money): Money {
  return money(-toMinor(a), a.currency);
}
export function sumMoney(xs: readonly Money[], currency: string = REPORTING_CURRENCY): Money {
  let total = 0n;
  for (const x of xs) {
    if (x.currency !== currency) throw new TypeError(`currency mismatch in sum: ${x.currency}`);
    total += toMinor(x);
  }
  return money(total, currency);
}
export const isZero = (m: Money): boolean => toMinor(m) === 0n;
export const cmpMoney = (a: Money, b: Money): number => {
  sameCurrency(a, b);
  const x = toMinor(a), y = toMinor(b);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Display only. Never parse this back into a Money. */
export function formatMoney(m: Money, opts: { compact?: boolean } = {}): string {
  const v = toMinor(m);
  const neg = v < 0n;
  const abs = neg ? -v : v;
  const whole = abs / 100n;
  const cents = abs % 100n;
  const sym = m.currency === "USD" ? "$" : `${m.currency} `;
  if (opts.compact && whole >= 1000n) {
    const n = Number(whole);
    const s = n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : `${(n / 1000).toFixed(1)}k`;
    return `${neg ? "-" : ""}${sym}${s}`;
  }
  const grouped = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}${sym}${grouped}.${cents.toString().padStart(2, "0")}`;
}

/** Where a declared input came from. Drives evidence grading. */
export type ProvenanceKind = "observed" | "declared" | "default";
export interface Provenance {
  readonly kind: ProvenanceKind;
  readonly sourceUrl?: string;
  readonly sourceAsOf: ISODate;
  readonly sampleSize?: number;
  readonly note?: string;
}

/** A -> D. Per input only. There is deliberately NO aggregate opportunity grade. */
export type EvidenceGrade = "A" | "B" | "C" | "D";
export const EVIDENCE_GRADES: readonly EvidenceGrade[] = ["A", "B", "C", "D"];

/**
 * Grade -> distribution width. Weak evidence MECHANICALLY widens the interval;
 * it is never a cosmetic badge sitting next to a confident-looking number.
 */
export const GRADE_KAPPA: Readonly<Record<EvidenceGrade, number>> = { A: 400, B: 120, C: 40, D: 12 };
export const GRADE_PERT_SPREAD: Readonly<Record<EvidenceGrade, number>> = { A: 1.0, B: 1.4, C: 2.0, D: 3.0 };

/** Guard used across the engine. Never clamps; a violated invariant throws. */
export function require_(cond: boolean, message: string): asserts cond {
  if (!cond) throw new Error(`invariant violated: ${message}`);
}
