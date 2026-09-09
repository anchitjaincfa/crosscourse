"use server";

/**
 * COMMIT, ARCHIVE, AND THE ONE WRITE THAT IS ALWAYS REFUSED.
 *
 * Every write goes through `repositories(ctx)`, which refuses in a fixed order:
 * not writable -> `READ_ONLY_DEMO`, missing capability -> `NOT_AUTHORIZED`,
 * wrong tenant -> `TENANT_MISMATCH`. This module returns that `WriteOutcome`
 * verbatim so the page can render a `RefusalNotice`. A refusal is never
 * swallowed and a write is never silently dropped — a demo that accepts a
 * button press and discards it teaches the operator that it worked.
 *
 * The assumption-set write is different, and deliberately so. It is refused
 * BEFORE storage with `FROZEN_SNAPSHOT`, because immutability is a domain fact,
 * not a database configuration: a committed opportunity froze the set, so
 * editing it would silently reprice a decision that has already been made. If
 * that check ran after the writable check, this read-only deployment would
 * report `READ_ONLY_DEMO` and the real reason would never be visible.
 */
import { refused, type OpportunityId, type Opportunity, type WriteOutcome } from "@/contracts";
import { getAuthContext } from "@/server/auth/context";
import { repositories } from "@/server/repositories";
import { ensureCorpusWired } from "./corpus-adapter";

export async function commitOpportunityAction(
  id: OpportunityId,
): Promise<WriteOutcome<Opportunity>> {
  ensureCorpusWired();
  const ctx = await getAuthContext();
  return repositories(ctx).opportunities.commit(ctx, id);
}

export async function archiveOpportunityAction(
  id: OpportunityId,
  reason: string,
): Promise<WriteOutcome<Opportunity>> {
  ensureCorpusWired();
  const ctx = await getAuthContext();
  const trimmed = reason.trim();
  if (trimmed === "") {
    return refused<Opportunity>(
      "NOT_AUTHORIZED",
      "An archive reason is required: an archived opportunity with no reason is a deleted one.",
    );
  }
  return repositories(ctx).opportunities.archive(ctx, id, trimmed);
}

/**
 * Attempting to edit an assumption set a committed forecast has frozen.
 *
 * There is no repository method for this, and there should not be: the answer
 * is always no. It is returned as a refusal rather than a thrown error so the
 * scenarios page can render it where the operator clicked.
 */
export async function editAssumptionSetAction(
  assumptionSetId: string,
): Promise<WriteOutcome<never>> {
  ensureCorpusWired();
  const ctx = await getAuthContext();
  const repos = repositories(ctx);
  const committed = await repos.opportunities.list(ctx, { stage: "committed" });
  const frozenBy = committed.filter((o) => o.assumptionSetId === assumptionSetId);
  if (frozenBy.length > 0) {
    return refused<never>(
      "FROZEN_SNAPSHOT",
      `Frozen at commit by ${frozenBy.length} committed opportunit${frozenBy.length === 1 ? "y" : "ies"}: ` +
        `${frozenBy.map((o) => o.title).join("; ")}. Create a new assumption set and a new forecast instead.`,
    );
  }
  return refused<never>(
    "READ_ONLY_DEMO",
    "No committed forecast has frozen this set, but this deployment has no database configured.",
  );
}
