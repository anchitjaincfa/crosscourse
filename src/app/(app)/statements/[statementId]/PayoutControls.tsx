"use client";

/**
 * The payout control.
 *
 * UI HIDING IS NOT AUTHORIZATION, so a role without `payout.approve` sees the
 * control area with an explicit refusal in it rather than an empty space where
 * a button used to be. The refusal is computed on the server in
 * `payoutActionView` and passed in; this component never decides anything.
 *
 * The button is a form submit, so the flow works with no client JavaScript at
 * all. `useActionState` only adds the returned refusal or confirmation.
 */
import { useActionState } from "react";
import { RefusalNotice } from "@/components/ui";
// Deep imports, not the barrel: the barrel re-exports the repository loaders,
// which would pull `node:crypto` and the Supabase client into this bundle.
import {
  PAYOUT_STATE_COPY,
  PAYOUT_STATE_LABEL,
  type PayoutActionView,
} from "@/composition/statements/payouts";
import { recordPayoutStateAction, type PayoutActionState } from "../actions";

export function PayoutControls({
  statementId,
  action,
}: {
  readonly statementId: string;
  readonly action: PayoutActionView;
}) {
  const [state, formAction, pending] = useActionState<PayoutActionState, FormData>(
    recordPayoutStateAction,
    null,
  );

  return (
    <div className="flex flex-col gap-3">
      <p className="text-[12px] leading-5 text-ink-soft">
        Current state: <strong className="text-ink">{PAYOUT_STATE_LABEL[action.current]}</strong>.{" "}
        {PAYOUT_STATE_COPY[action.current]}
      </p>

      {action.refusal !== null && <RefusalNotice outcome={action.refusal} action="Approve payout" />}

      {action.terminal ? (
        <p className="text-[12px] text-ink-soft">
          This is a terminal state. There is no un-approve and no un-pay: a correction is a new
          record, never a rewritten one.
        </p>
      ) : (
        <form action={formAction} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="statementId" value={statementId} />
          <input type="hidden" name="state" value={action.next ?? ""} />
          <button
            type="submit"
            disabled={pending || !action.permitted}
            className="rounded border border-line px-2.5 py-1 text-[12px] font-medium text-ink-soft hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Recording…" : action.label}
          </button>
          <span className="text-[11px] text-ink-soft">
            Records a decision. No funds are transmitted by Crosscourse, ever.
          </span>
        </form>
      )}

      {state !== null && !state.ok && <RefusalNotice outcome={state} action="Record payout state" />}
      {state !== null && state.ok && (
        <p className="rounded border border-good px-3 py-2 text-[12px] text-good">
          Recorded: payout state is now {PAYOUT_STATE_LABEL[state.value]}. No money moved.
        </p>
      )}
    </div>
  );
}
