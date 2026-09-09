/**
 * Cash arithmetic.
 *
 *   CF_t = inflows_t - outflows_t
 *   K_t  = sum over tau <= t of CF_tau
 *   PWC  = max(0, -min_t K_t)
 *
 * All values are bigint minor units. No float ever touches a money path here.
 *
 * Two decisions worth reading before editing:
 *
 * 1. BREAK-EVEN IS THE LAST RECOVERY, NOT THE FIRST CROSSING. A cumulative
 *    series that touches zero in month 3, dips negative again in month 5 and
 *    only recovers for good in month 8 broke even in month 8. Reporting month 3
 *    tells an operator they are funded when they are not. So break-even is the
 *    first t such that K_u >= 0 for EVERY u >= t.
 *
 * 2. RESERVES RECLASSIFY CASH, THEY ARE NOT EXPENSES. A reserve appears here as
 *    an outflow on the hold date and an inflow on the release date, and it never
 *    appears in contribution at all.
 */

/** Read-only view over a bigint series, so callers may pass BigInt64Array. */
export type BigSeries = { readonly length: number; readonly [index: number]: bigint };

const at = (s: BigSeries, i: number): bigint => s[i] ?? 0n;

/** K_t for every t. Allocates one array; callers in hot loops reuse buffers. */
export function cumulate(flows: BigSeries): BigInt64Array {
  const out = new BigInt64Array(flows.length);
  let k = 0n;
  for (let i = 0; i < flows.length; i += 1) {
    k += at(flows, i);
    out[i] = k;
  }
  return out;
}

/** min_t K_t. Returns 0n for an empty series. */
export function minCumulative(flows: BigSeries): bigint {
  let k = 0n;
  let lo = 0n;
  for (let i = 0; i < flows.length; i += 1) {
    k += at(flows, i);
    if (k < lo) lo = k;
  }
  return lo;
}

/** PWC = max(0, -min_t K_t), computed straight off the FLOW series. */
export function peakWorkingCapitalFromFlows(flows: BigSeries): bigint {
  const lo = minCumulative(flows);
  return lo < 0n ? -lo : 0n;
}

/** PWC from an already-cumulated series. */
export function peakWorkingCapital(cumulativeSeries: BigSeries): bigint {
  let lo = 0n;
  for (let i = 0; i < cumulativeSeries.length; i += 1) {
    const v = at(cumulativeSeries, i);
    if (v < lo) lo = v;
  }
  return lo < 0n ? -lo : 0n;
}

/**
 * The first index t with K_u >= 0 for every u >= t, or undefined if the series
 * never stays non-negative. Scanning BACKWARDS is what makes this the last
 * recovery rather than the first temporary crossing.
 */
export function breakEvenIndex(cumulativeSeries: BigSeries): number | undefined {
  const n = cumulativeSeries.length;
  if (n === 0) return undefined;
  if (at(cumulativeSeries, n - 1) < 0n) return undefined;
  let idx = 0;
  for (let i = n - 1; i >= 0; i -= 1) {
    if (at(cumulativeSeries, i) < 0n) {
      idx = i + 1;
      break;
    }
  }
  return idx;
}

/** Ascending in-place sort of a bigint buffer. */
export function sortBig(values: BigInt64Array): BigInt64Array {
  values.sort();
  return values;
}

/**
 * Nearest-rank percentile over an ASCENDING series. Nearest-rank, not linear
 * interpolation: interpolating between two minor-unit amounts would require a
 * division whose remainder has no monetary meaning.
 */
export function percentile(sortedAscending: BigSeries, p: number): bigint {
  const n = sortedAscending.length;
  if (n === 0) return 0n;
  const rank = Math.ceil(Math.min(Math.max(p, 0), 1) * n) - 1;
  return at(sortedAscending, Math.min(n - 1, Math.max(0, rank)));
}

/** Arithmetic mean, floored toward negative infinity so it stays an integer. */
export function meanBig(values: BigSeries): bigint {
  const n = BigInt(values.length);
  if (n === 0n) return 0n;
  let total = 0n;
  for (let i = 0; i < values.length; i += 1) total += at(values, i);
  return floorDiv(total, n);
}

/** Floor division for bigint; the built-in `/` truncates toward zero. */
export function floorDiv(a: bigint, b: bigint): bigint {
  if (b === 0n) return 0n;
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}

/** ppm of an amount, floored. Rates are integer ppm; money stays bigint. */
export const applyPpm = (amount: bigint, ppmRate: number): bigint =>
  floorDiv(amount * BigInt(Math.round(ppmRate)), 1_000_000n);
