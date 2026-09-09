"use client";

/**
 * Commit and archive.
 *
 * Both calls go through `src/composition/opportunity/actions`, which goes
 * through `repositories(ctx)`. With no database configured every write comes
 * back refused with `READ_ONLY_DEMO` and that refusal is RENDERED — a demo that
 * accepts a click and drops it is teaching the operator that the button worked.
 *
 * Disabling the buttons is not the mechanism. The refusal is: the buttons stay
 * live, the write is attempted, and the reason comes back from the shared
 * registry. UI hiding is not authorization and it is not honesty either.
 */
import { useState, useTransition } from "react";
import { RefusalNotice } from "@/components/ui";
import { asId, type Opportunity, type OpportunityStage, type WriteOutcome } from "@/contracts";
import {
  archiveOpportunityAction,
  commitOpportunityAction,
} from "@/composition/opportunity/actions";

const BUTTON =
  "rounded-sm border border-line px-2 py-1 text-[12px] hover:border-accent hover:text-accent disabled:opacity-50";

export function OpportunityActions({
  id,
  stage,
  writable,
}: {
  readonly id: string;
  readonly stage: OpportunityStage;
  readonly writable: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<WriteOutcome<Opportunity> | null>(null);
  const [action, setAction] = useState<string>("");
  const [reason, setReason] = useState("");

  const run = (label: string, call: () => Promise<WriteOutcome<Opportunity>>): void => {
    setAction(label);
    startTransition(() => {
      void call().then(setOutcome);
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12px] text-ink-soft">
        {writable
          ? "A database is configured; writes will be attempted and audited."
          : "No database is configured. Every write below will be refused out loud, with the reason from the shared registry — never silently dropped."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={BUTTON}
          disabled={pending || stage === "committed"}
          onClick={() => run("Commit opportunity", () => commitOpportunityAction(asId<"Opportunity">(id)))}
        >
          {stage === "committed" ? "Already committed" : "Commit opportunity"}
        </button>
        <input
          type="text"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Archive reason"
          aria-label="Archive reason"
          className="min-w-0 flex-1 rounded-sm border border-line bg-paper px-2 py-1 text-[12px]"
        />
        <button
          type="button"
          className={BUTTON}
          disabled={pending || stage === "archived"}
          onClick={() =>
            run("Archive opportunity", () => archiveOpportunityAction(asId<"Opportunity">(id), reason))
          }
        >
          Archive
        </button>
      </div>
      {outcome !== null && <RefusalNotice outcome={outcome} action={action} />}
      {outcome !== null && outcome.ok && (
        <p className="rounded border border-good px-3 py-2 text-[12px] text-good">
          {action} accepted. Stage is now {outcome.value.stage}.
        </p>
      )}
    </div>
  );
}
