/**
 * The platform reports an operator can select on the import surface.
 *
 * These are the corpus's own fixtures, not a second copy of them. `DUPLICATE_ROWS`
 * exists in the corpus for exactly one purpose — to make idempotency
 * demonstrable rather than asserted — so it is offered here as a first-class
 * choice.
 */
import { DUPLICATE_ROWS, SALES_HISTORY, SALES_HISTORY_WITH_DUPLICATES } from "@/corpus";
import type { ImportRow } from "@/contracts/schemas";

export interface SeededReport {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly rows: readonly ImportRow[];
}

export const SEEDED_REPORTS: readonly SeededReport[] = [
  {
    id: "SALES_HISTORY",
    label: "SALES_HISTORY",
    description:
      "Fourteen months of simulated platform rows for the two launched editions: sales, " +
      "refunds inside the guarantee window, chargebacks, reserve holds and releases, and two " +
      "rows on dimensions no settlement rule covers.",
    rows: SALES_HISTORY,
  },
  {
    id: "DUPLICATE_ROWS",
    label: "DUPLICATE_ROWS",
    description:
      "Byte-identical repeats of three rows that already appear in SALES_HISTORY. Every " +
      "component of the six-part key matches, so importing this must insert nothing.",
    rows: DUPLICATE_ROWS,
  },
  {
    id: "SALES_HISTORY_WITH_DUPLICATES",
    label: "SALES_HISTORY_WITH_DUPLICATES",
    description:
      "The full history with the duplicate set appended. A single import of this file must " +
      "insert the history once and report the appended rows as duplicates.",
    rows: SALES_HISTORY_WITH_DUPLICATES,
  },
];

export function findReport(id: string): SeededReport | null {
  return SEEDED_REPORTS.find((r) => r.id === id) ?? null;
}

/** A short excerpt, so the operator can see the shape of what they are importing. */
export function excerptOf(rows: readonly ImportRow[], limit = 3): string {
  return JSON.stringify(rows.slice(0, limit), null, 2);
}
