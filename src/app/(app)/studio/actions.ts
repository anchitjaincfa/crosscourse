"use server";

/**
 * Advancing a production stage.
 *
 * The write goes through `src/server` — `Repositories.editions.updateStage` —
 * and NOTHING here decides whether it is allowed. Capability and tenancy are
 * enforced in the repository layer, and when no database is configured the
 * read-only repositories refuse with `READ_ONLY_DEMO`.
 *
 * The refusal is carried back on the URL and rendered by the page as a
 * `RefusalNotice`, using the reason code the repository returned. That is the
 * whole point: a demo that silently accepts a write and drops it teaches the
 * operator that the button worked.
 */
import { redirect } from "next/navigation";
import { asId, type PipelineStage, type StageStatus } from "@/contracts";
import { studioRepositories } from "@/composition/studio";
import { getAuthContext } from "@/server/auth/context";

/** not_started -> in_progress -> done. A blocked or finished stage advances nowhere. */
function nextStatus(status: StageStatus): StageStatus | null {
  if (status === "not_started") return "in_progress";
  if (status === "in_progress") return "done";
  return null;
}

export async function advanceStageAction(formData: FormData): Promise<void> {
  const editionId = String(formData.get("editionId") ?? "");
  const stageId = String(formData.get("stageId") ?? "");
  const back = `/studio/${encodeURIComponent(editionId)}`;
  const tag = encodeURIComponent(stageId);

  const ctx = await getAuthContext();
  const repos = studioRepositories(ctx);

  const stages = await repos.editions.listStages(ctx, asId<"Edition">(editionId));
  const stage = stages.find((s) => s.id === stageId);
  if (stage === undefined) {
    // Not reachable for this tenant and audience — the repository already decided.
    redirect(`${back}?refused=TENANT_MISMATCH&stage=${tag}`);
  }

  const next = nextStatus(stage.status);
  if (next === null) {
    // Not a refusal, a state: this stage has nowhere to advance to.
    redirect(`${back}?nochange=${tag}`);
  }

  const outcome = await repos.editions.updateStage(ctx, {
    ...stage,
    status: next,
  } satisfies PipelineStage);
  if (!outcome.ok) {
    redirect(`${back}?refused=${outcome.refusedBecause}&stage=${tag}`);
  }
  redirect(`${back}?advanced=${tag}`);
}
