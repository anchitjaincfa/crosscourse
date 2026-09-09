"use client";

/**
 * Record or update one rights declaration.
 *
 * The only write control on this surface, and it writes METADATA: a right, a
 * territory, a term, exclusivity, a declared state and a note. There is no file
 * input here or anywhere else in `/rights` — Crosscourse stores no binaries.
 *
 * When the deployment has no database the repository refuses with
 * READ_ONLY_DEMO and that refusal is rendered verbatim. The button stays live on
 * purpose: a disabled control teaches nothing, a visible refusal teaches that
 * the write was refused rather than dropped.
 */
import { useActionState } from "react";
import { RIGHT_KINDS, RIGHT_LABEL, type RightKind } from "@/contracts";
import { RefusalNotice } from "@/components/ui";
import { upsertRightsDeclarationAction } from "./actions";
import { IDLE, type RightsActionState } from "./action-state";

const STATES: readonly { readonly value: string; readonly label: string }[] = [
  { value: "not_requested", label: "Not requested" },
  { value: "requested", label: "Requested" },
  { value: "granted", label: "Granted" },
  { value: "refused", label: "Refused" },
  { value: "expired", label: "Expired" },
];

const field = "w-full rounded border border-line bg-panel px-2 py-1 text-[12px]";
const label = "block text-[11px] font-semibold uppercase tracking-wider text-ink-soft";

export function DeclareRightForm({
  editionId,
  territory,
  requiredRights,
  defaultTermFrom,
  defaultTermTo,
  readOnly,
}: {
  readonly editionId: string;
  readonly territory: string;
  readonly requiredRights: readonly RightKind[];
  readonly defaultTermFrom: string;
  readonly defaultTermTo: string;
  readonly readOnly: boolean;
}) {
  const [state, formAction, pending] = useActionState<RightsActionState, FormData>(
    upsertRightsDeclarationAction,
    IDLE,
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="editionId" value={editionId} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label className={label} htmlFor="right">
            Right
          </label>
          <select id="right" name="right" className={field} defaultValue={requiredRights[0] ?? "translate"}>
            {RIGHT_KINDS.map((right) => (
              <option key={right} value={right}>
                {RIGHT_LABEL[right]}
                {requiredRights.includes(right) ? " — required by this tier" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="state">
            Declared state
          </label>
          <select id="state" name="state" className={field} defaultValue="requested">
            {STATES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={label} htmlFor="territory">
            Territory
          </label>
          <input id="territory" name="territory" className={field} defaultValue={territory} />
        </div>
        <div className="flex items-end gap-2">
          <input id="exclusive" name="exclusive" type="checkbox" className="h-3.5 w-3.5" />
          <label htmlFor="exclusive" className="text-[12px]">
            Exclusive grant
          </label>
        </div>
        <div>
          <label className={label} htmlFor="termFrom">
            Term from
          </label>
          <input id="termFrom" name="termFrom" className={field} defaultValue={defaultTermFrom} placeholder="YYYY-MM-DD" />
        </div>
        <div>
          <label className={label} htmlFor="termTo">
            Term to
          </label>
          <input id="termTo" name="termTo" className={field} defaultValue={defaultTermTo} placeholder="YYYY-MM-DD" />
        </div>
      </div>

      <div>
        <label className={label} htmlFor="note">
          Provenance note
        </label>
        <input
          id="note"
          name="note"
          className={field}
          placeholder="What was agreed, and where the paperwork lives."
        />
      </div>

      <p className="text-[11px] text-ink-soft">
        This records a declaration. Crosscourse does not verify the licence, adjudicate chain of
        title, or decide whether you may publish. No document is uploaded: evidence is referenced by
        an external link and an optional digest.
      </p>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded border border-accent px-3 py-1 text-[12px] font-semibold text-accent hover:bg-accent-soft disabled:opacity-60"
        >
          {pending ? "Recording…" : "Record declaration"}
        </button>
        {readOnly && (
          <span className="text-[11px] text-ink-soft">
            This deployment has no database configured. The write will be refused, not dropped.
          </span>
        )}
      </div>

      {state.error !== undefined && (
        <p role="alert" className="text-[12px] text-bad">
          {state.error}
        </p>
      )}
      {state.outcome !== undefined && !state.outcome.ok && (
        <RefusalNotice outcome={state.outcome} action={state.action} />
      )}
      {state.outcome !== undefined && state.outcome.ok && (
        <p className="text-[12px] text-good">Declaration recorded.</p>
      )}
    </form>
  );
}
