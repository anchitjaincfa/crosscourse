"use client";

/**
 * Attempting to edit a frozen assumption set.
 *
 * A forecast freezes its assumption set at commit — canonical input JSON, rule
 * JSON and a digest — so that a later corpus edit can never silently reprice a
 * decision already taken. The write is therefore refused, and the refusal is
 * RENDERED with `FROZEN_SNAPSHOT` from the shared registry. It is never dropped
 * silently, and it never fails with a generic error that hides the actual rule.
 */
import { useState, useTransition } from "react";
import { RefusalNotice } from "@/components/ui";
import type { WriteOutcome } from "@/contracts";
import { editAssumptionSetAction } from "@/composition/opportunity/actions";

export function FrozenSetAttempt({
  assumptionSetId,
  name,
}: {
  readonly assumptionSetId: string;
  readonly name: string;
}) {
  const [pending, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<WriteOutcome<never> | null>(null);

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(() => {
            void editAssumptionSetAction(assumptionSetId).then(setOutcome);
          })
        }
        className="self-start rounded-sm border border-line px-2 py-1 text-[12px] hover:border-accent hover:text-accent disabled:opacity-50"
      >
        Edit “{name}”
      </button>
      {outcome !== null && <RefusalNotice outcome={outcome} action={`Edit assumption set ${name}`} />}
    </div>
  );
}
