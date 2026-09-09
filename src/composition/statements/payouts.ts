/**
 * Payout states — and the thing they are NOT.
 *
 * CROSSCOURSE NEVER TRANSMITS FUNDS. `draft -> approved -> marked_paid` is a
 * record of what an operator decided and what they recorded as paid somewhere
 * else entirely. Nothing in this product moves money, opens a rail, or talks to
 * a bank, and no copy on any surface may imply otherwise.
 *
 * Authorization lives in `src/server`: `setPayoutState` checks `payout.approve`
 * and the transition table before it writes. This module exists so the SURFACE
 * can say, out loud and in advance, why a control is refused — because hiding
 * the button is not authorization, and a role that cannot approve deserves to
 * be told so rather than left wondering where the control went.
 *
 * The transition table itself is imported from `@/server`. Restating it here
 * would be a second state machine that eventually disagrees with the first.
 */
import {
  PAYOUT_STATES,
  can,
  refused,
  type AuthContext,
  type PayoutState,
  type Statement,
  type WriteOutcome,
} from "@/contracts";
// Imported from the leaf module rather than the `@/server` barrel ON PURPOSE:
// this file is reachable from a client component, and the barrel drags
// `node:crypto` and the Supabase client into the browser bundle. The leaf is
// pure — it imports one type from `@/contracts` and nothing else.
import { PAYOUT_TRANSITIONS, payoutTransitionRefusal } from "@/server/repositories/core/payout-state";

export const PAYOUT_STATE_LABEL: Readonly<Record<PayoutState, string>> = {
  draft: "Draft",
  approved: "Approved",
  marked_paid: "Marked paid",
};

export const PAYOUT_STATE_COPY: Readonly<Record<PayoutState, string>> = {
  draft: "Assembled but not approved. Nothing has been decided.",
  approved: "An operator with payout.approve recorded a decision to pay. No funds moved.",
  marked_paid: "An operator recorded that this was paid elsewhere. Crosscourse did not pay it.",
};

export interface PayoutActionView {
  readonly current: PayoutState;
  /** The single legal next state, or null at a terminal state. */
  readonly next: PayoutState | null;
  readonly terminal: boolean;
  /** Whether this role holds `payout.approve`. Never used to HIDE the control. */
  readonly permitted: boolean;
  /** Rendered as a RefusalNotice when the role may not act. */
  readonly refusal: WriteOutcome<PayoutState> | null;
  readonly label: string;
}

const nextStateOf = (from: PayoutState): PayoutState | null => PAYOUT_TRANSITIONS[from][0] ?? null;

/**
 * What the payout control should render for this context and statement.
 *
 * A role without `payout.approve` gets a refusal object, not an absent button:
 * the surface shows the refusal reason code from the shared registry, so the
 * user can see that the system refused rather than that the page forgot.
 */
export function payoutActionView(ctx: AuthContext, statement: Statement): PayoutActionView {
  const current = statement.payoutState;
  const next = nextStateOf(current);
  const permitted = can(ctx, "payout.approve");
  return {
    current,
    next,
    terminal: next === null,
    permitted,
    refusal: permitted
      ? null
      : refused<PayoutState>(
          "NOT_AUTHORIZED",
          `role ${ctx.role} lacks payout.approve, so it cannot move payout state ` +
            `${current}${next === null ? "" : ` -> ${next}`}.`,
        ),
    label: next === null ? `${PAYOUT_STATE_LABEL[current]} (terminal)` : `Record ${PAYOUT_STATE_LABEL[next]}`,
  };
}

/**
 * Evaluate a requested transition BEFORE calling the repository.
 *
 * The order and the reason codes mirror `buildRepositories.setPayoutState`
 * exactly — capability first, then legality — so the preview a surface renders
 * and the refusal the write returns can never say different things.
 */
export function evaluatePayoutTransition(
  ctx: AuthContext,
  from: PayoutState,
  to: PayoutState,
): WriteOutcome<PayoutState> {
  if (!can(ctx, "payout.approve")) {
    return refused<PayoutState>("NOT_AUTHORIZED", `role ${ctx.role} lacks payout.approve`);
  }
  const illegal = payoutTransitionRefusal(from, to);
  if (illegal) return refused<PayoutState>("NOT_AUTHORIZED", illegal);
  return { ok: true, value: to };
}

/** Runtime-validated parse of a form field. An unknown state is not a state. */
export function parsePayoutState(raw: unknown): PayoutState | null {
  if (typeof raw !== "string") return null;
  return PAYOUT_STATES.find((s) => s === raw) ?? null;
}
