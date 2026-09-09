/**
 * The payout state machine.
 *
 * CROSSCOURSE NEVER TRANSMITS FUNDS. These are record-keeping states: what an
 * operator has approved and what they have recorded as paid elsewhere. Nothing
 * in this product moves money, and nothing here should ever be read as though
 * it did.
 *
 * Forward only, one step at a time: draft -> approved -> marked_paid. There is
 * no un-approve and no un-pay; correcting a mistake is a new record, not a
 * rewritten one. A no-op transition (X -> X) is also rejected, so an idempotent
 * retry cannot be mistaken for an approval that happened twice.
 */
import type { PayoutState } from "@/contracts";

export const PAYOUT_TRANSITIONS: Readonly<Record<PayoutState, readonly PayoutState[]>> = {
  draft: ["approved"],
  approved: ["marked_paid"],
  marked_paid: [],
};

export const isLegalPayoutTransition = (from: PayoutState, to: PayoutState): boolean =>
  PAYOUT_TRANSITIONS[from].includes(to);

export function payoutTransitionRefusal(from: PayoutState, to: PayoutState): string | null {
  if (isLegalPayoutTransition(from, to)) return null;
  const allowed = PAYOUT_TRANSITIONS[from];
  return allowed.length === 0
    ? `payout is already ${from}; it is a terminal state`
    : `illegal payout transition ${from} -> ${to} (only ${allowed.join(", ")} is allowed from ${from})`;
}
