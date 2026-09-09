"use server";
/**
 * Recording a payout state.
 *
 * CROSSCOURSE NEVER TRANSMITS FUNDS. This action changes a string on a record.
 * There is no rail behind it, no provider, and no side effect outside this
 * workspace.
 *
 * The role comes from the signed session cookie via `getAuthContext()`, never
 * from the form. The form supplies only a statement id and a target state, both
 * of which are re-validated, and the repository then re-checks the capability
 * and the transition table before it writes. Three checks, none of which trusts
 * the client: that is the point.
 */
import { revalidatePath } from "next/cache";
import { refused, type PayoutState, type WriteOutcome } from "@/contracts";
import {
  evaluatePayoutTransition,
  parsePayoutState,
  statementsRepositories,
} from "@/composition/statements";
import { getAuthContext } from "@/server/auth/context";

export type PayoutActionState = WriteOutcome<PayoutState> | null;

export async function recordPayoutStateAction(
  _previous: PayoutActionState,
  formData: FormData,
): Promise<PayoutActionState> {
  const ctx = await getAuthContext();

  const rawId = formData.get("statementId");
  const target = parsePayoutState(formData.get("state"));
  if (typeof rawId !== "string" || rawId === "" || target === null) {
    return refused<PayoutState>("NOT_AUTHORIZED", "Malformed payout request; nothing was written.");
  }

  const repos = statementsRepositories(ctx);
  const current = await repos.ledger.getStatement(ctx, rawId);
  if (current === null) {
    return refused<PayoutState>("TENANT_MISMATCH", `No statement ${rawId} is visible to your role.`);
  }

  // Evaluated here as well as in the repository so the refusal a surface shows
  // and the refusal a write returns can never disagree.
  const permitted = evaluatePayoutTransition(ctx, current.payoutState, target);
  if (!permitted.ok) return permitted;

  const outcome = await repos.ledger.setPayoutState(ctx, rawId, target);
  revalidatePath(`/statements/${rawId}`);
  revalidatePath("/statements");
  if (!outcome.ok) {
    return outcome.detail === undefined
      ? refused<PayoutState>(outcome.refusedBecause)
      : refused<PayoutState>(outcome.refusedBecause, outcome.detail);
  }
  return { ok: true, value: outcome.value.payoutState };
}
