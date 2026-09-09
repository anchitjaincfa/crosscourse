/**
 * The journal-balance invariant, in TypeScript.
 *
 * The database enforces this too (a deferred constraint trigger, migration
 * 0002). It is duplicated here on purpose: the trigger cannot run in read-only
 * demo mode or in CI, where there is no database at all, and an invariant that
 * only holds when Postgres is reachable is not an invariant.
 *
 * A journal balances PER CURRENCY. Summing across currencies is meaningless, so
 * this never adds two currencies together — it partitions first.
 */
import type { JournalEntry, JournalPosting } from "@/contracts";

/** Signed minor units per currency. bigint only; floating point never appears. */
export function balanceByCurrency(postings: readonly JournalPosting[]): ReadonlyMap<string, bigint> {
  const totals = new Map<string, bigint>();
  for (const posting of postings) {
    const currency = posting.amount.currency;
    totals.set(currency, (totals.get(currency) ?? 0n) + BigInt(posting.amount.minor));
  }
  return totals;
}

export interface Imbalance {
  readonly currency: string;
  readonly minor: string;
}

/** Every currency that does not sum to zero. Empty means the journal balances. */
export function imbalancesOf(postings: readonly JournalPosting[]): readonly Imbalance[] {
  const out: Imbalance[] = [];
  for (const [currency, total] of balanceByCurrency(postings)) {
    if (total !== 0n) out.push({ currency, minor: total.toString() });
  }
  return out;
}

export const journalBalances = (entry: JournalEntry): boolean =>
  imbalancesOf(entry.postings).length === 0;

export function assertJournalBalances(entry: JournalEntry): void {
  const bad = imbalancesOf(entry.postings);
  if (bad.length === 0) return;
  const detail = bad.map((b) => `${b.currency} ${b.minor}`).join(", ");
  throw new Error(
    `invariant violated: journal ${entry.id} does not balance to zero per currency (${detail})`,
  );
}
