/**
 * Crosscourse — the allocation board.
 *
 * EXACT two-constraint subset enumeration: cash budget AND studio hours. Every
 * one of the 2^n subsets is enumerated and tested; there is no pruning, no
 * greedy ordering and no knapsack DP. The answer returned is the true optimum
 * for the inputs given.
 *
 * OPTIMAL ONLY FOR THESE INPUTS AND CONSTRAINTS. This routine is optimal with
 * respect to exactly two constraints and one objective, over at most
 * MAX_CANDIDATES candidates, given values the operator declared. It is not a
 * portfolio optimiser, it does not model interactions between editions, and a
 * different constraint set has a different optimum.
 *
 * It REFUSES above MAX_CANDIDATES rather than degrading to a heuristic. A
 * routine that silently becomes greedy when the input grows is worse than one
 * that stops: the caller would keep reading "optimal" off a screen that is no
 * longer showing one.
 *
 * Money is bigint minor units throughout the enumeration and a `Money` decimal
 * string at the boundary. Shares are integer ppm. No float touches a money path.
 */
import {
  PPM_ONE,
  REPORTING_CURRENCY,
  money,
  toMinor,
  type Money,
  type Ppm,
} from "@/contracts";

/** 2^12 = 4096 subsets: exhaustive, instant, and honest. */
export const MAX_CANDIDATES = 12;

export interface AllocationCandidate {
  readonly id: string;
  readonly label: string;
  readonly locale: string;
  readonly category: string;
  /** Cash the edition consumes. */
  readonly cost: Money;
  readonly studioHours: number;
  /** The objective: declared expected contribution for this edition. */
  readonly value: Money;
}

export interface AllocationConstraints {
  readonly budget: Money;
  readonly studioHours: number;
  /**
   * Share of chosen VALUE above which one locale or one category is flagged.
   * Integer ppm. Default 600_000 ppm = 60%.
   */
  readonly concentrationThresholdPpm?: Ppm;
}

export const DEFAULT_CONCENTRATION_PPM: Ppm = 600_000;

export interface ConcentrationWarning {
  readonly dimension: "locale" | "category";
  readonly key: string;
  readonly sharePpm: Ppm;
  readonly thresholdPpm: Ppm;
  readonly message: string;
}

export interface AllocationResult {
  readonly chosen: readonly AllocationCandidate[];
  readonly totalValue: Money;
  readonly totalCost: Money;
  readonly totalStudioHours: number;
  readonly remainingBudget: Money;
  readonly remainingStudioHours: number;
  readonly warnings: readonly ConcentrationWarning[];
  /** How many subsets were enumerated. Proof that nothing was pruned. */
  readonly subsetsEvaluated: number;
  readonly method: "exact-subset-enumeration";
  readonly note: string;
}

export const ALLOCATION_NOTE =
  "Exact subset enumeration over both constraints. Optimal only for these inputs " +
  "and constraints; declared values in, declared values out.";

function shareWarnings(
  chosen: readonly AllocationCandidate[],
  totalValue: bigint,
  thresholdPpm: Ppm,
): readonly ConcentrationWarning[] {
  if (totalValue <= 0n || chosen.length === 0) return [];
  const out: ConcentrationWarning[] = [];
  const dims = [
    { dimension: "locale" as const, key: (c: AllocationCandidate) => c.locale },
    { dimension: "category" as const, key: (c: AllocationCandidate) => c.category },
  ];
  for (const dim of dims) {
    const totals = new Map<string, bigint>();
    for (const c of chosen) {
      const k = dim.key(c);
      totals.set(k, (totals.get(k) ?? 0n) + toMinor(c.value));
    }
    for (const [key, sum] of totals) {
      // Integer ppm, floor. No floating-point share of money, ever.
      const sharePpm = Number((sum * BigInt(PPM_ONE)) / totalValue);
      if (sharePpm > thresholdPpm) {
        out.push({
          dimension: dim.dimension,
          key,
          sharePpm,
          thresholdPpm,
          message: `${(sharePpm / 10_000).toFixed(1)}% of the selected value sits in one ${dim.dimension} (${key}).`,
        });
      }
    }
  }
  return out;
}

/**
 * Choose the highest-value subset that fits both constraints.
 *
 * Ties are broken deterministically: fewer editions first (less capital at
 * risk for the same value), then the lexicographically smallest id sequence, so
 * the same board always produces the same answer.
 */
export function allocate(
  candidates: readonly AllocationCandidate[],
  constraints: AllocationConstraints,
): AllocationResult {
  if (candidates.length > MAX_CANDIDATES) {
    throw new Error(
      `invariant violated: allocation enumerates every subset exactly and refuses above ` +
        `${MAX_CANDIDATES} candidates (got ${candidates.length}). Narrow the board rather than ` +
        `degrading to a greedy heuristic that would still be labelled optimal.`,
    );
  }
  const currency = constraints.budget.currency;
  for (const c of candidates) {
    if (c.cost.currency !== currency || c.value.currency !== currency) {
      throw new TypeError(
        `currency mismatch in allocation: ${c.id} uses ${c.cost.currency}/${c.value.currency}, budget is ${currency}`,
      );
    }
    if (!Number.isFinite(c.studioHours) || c.studioHours < 0) {
      throw new TypeError(`invariant violated: studioHours must be a non-negative number (${c.id})`);
    }
  }

  const budget = toMinor(constraints.budget);
  const hourCap = constraints.studioHours;
  const n = candidates.length;
  const totalSubsets = 1 << n;

  let bestMask = 0;
  let bestValue = -1n;
  let bestCount = Number.MAX_SAFE_INTEGER;
  let bestIds = "";

  for (let mask = 0; mask < totalSubsets; mask += 1) {
    let cost = 0n;
    let value = 0n;
    let hours = 0;
    let count = 0;
    const ids: string[] = [];
    for (let i = 0; i < n; i += 1) {
      if ((mask & (1 << i)) === 0) continue;
      const c = candidates[i];
      if (c === undefined) continue;
      cost += toMinor(c.cost);
      value += toMinor(c.value);
      hours += c.studioHours;
      count += 1;
      ids.push(c.id);
    }
    if (cost > budget || hours > hourCap) continue;
    const idKey = ids.join("|");
    const better =
      value > bestValue ||
      (value === bestValue && count < bestCount) ||
      (value === bestValue && count === bestCount && idKey < bestIds);
    if (better) {
      bestMask = mask;
      bestValue = value;
      bestCount = count;
      bestIds = idKey;
    }
  }

  const chosen = candidates.filter((_, i) => (bestMask & (1 << i)) !== 0);
  const totalCostMinor = chosen.reduce((acc, c) => acc + toMinor(c.cost), 0n);
  const totalValueMinor = chosen.reduce((acc, c) => acc + toMinor(c.value), 0n);
  const hours = chosen.reduce((acc, c) => acc + c.studioHours, 0);

  return {
    chosen,
    totalValue: money(totalValueMinor, currency),
    totalCost: money(totalCostMinor, currency),
    totalStudioHours: hours,
    remainingBudget: money(budget - totalCostMinor, currency),
    remainingStudioHours: hourCap - hours,
    warnings: shareWarnings(
      chosen,
      totalValueMinor,
      constraints.concentrationThresholdPpm ?? DEFAULT_CONCENTRATION_PPM,
    ),
    subsetsEvaluated: totalSubsets,
    method: "exact-subset-enumeration",
    note: ALLOCATION_NOTE,
  };
}

/**
 * Greedy-by-value, provided ONLY so tests can demonstrate that the exact answer
 * differs from it. It is not used by `allocate` and must never be.
 */
export function greedyByValueForComparison(
  candidates: readonly AllocationCandidate[],
  constraints: AllocationConstraints,
): { readonly chosen: readonly AllocationCandidate[]; readonly totalValue: Money } {
  const currency = constraints.budget.currency;
  let budget = toMinor(constraints.budget);
  let hours = constraints.studioHours;
  const chosen: AllocationCandidate[] = [];
  const ordered = [...candidates].sort((a, b) => {
    const d = toMinor(b.value) - toMinor(a.value);
    return d > 0n ? 1 : d < 0n ? -1 : a.id.localeCompare(b.id);
  });
  for (const c of ordered) {
    const cost = toMinor(c.cost);
    if (cost <= budget && c.studioHours <= hours) {
      chosen.push(c);
      budget -= cost;
      hours -= c.studioHours;
    }
  }
  return {
    chosen,
    totalValue: money(
      chosen.reduce((acc, c) => acc + toMinor(c.value), 0n),
      currency === "" ? REPORTING_CURRENCY : currency,
    ),
  };
}
