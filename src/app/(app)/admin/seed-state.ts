/**
 * The last reseed outcome, for THIS server instance.
 *
 * A server action cannot hand a value back to the server component that
 * re-renders after it, so the outcome is parked here and read on the next
 * render. It is deliberately process-local and deliberately labelled that way
 * in the UI: this deployment is serverless, a later request may land on a
 * different instance, and a blank slot means "not in this instance", never
 * "the seed failed".
 *
 * It is state ABOUT a write, not a substitute for one. The database is the
 * record; this is a receipt.
 */
import type { WriteOutcome } from "@/contracts";
import type { SeedReport } from "@/server";

export interface ReseedOutcome {
  readonly at: string;
  readonly actor: string;
  readonly outcome: WriteOutcome<SeedReport>;
}

let last: ReseedOutcome | null = null;

export function recordReseed(outcome: ReseedOutcome): void {
  last = outcome;
}

export function lastReseed(): ReseedOutcome | null {
  return last;
}
