"use server";

/**
 * Rights server actions.
 *
 * Every write goes through `Repositories`, which applies the refusal order in
 * one place: not writable -> READ_ONLY_DEMO, missing capability ->
 * NOT_AUTHORIZED, wrong tenant -> TENANT_MISMATCH. This module never checks a
 * role itself, because a check here would be a second opinion, and the one that
 * matters is the repository's.
 *
 * These actions RECORD A DECLARATION. They do not verify a licence, establish
 * anything about chain of title, or accept a file: `AttachmentRef` is a label, a
 * URL and an optional digest, and there is no upload path anywhere.
 */
import { revalidatePath } from "next/cache";
import {
  RIGHT_KINDS,
  asId,
  isoDate,
  type AssetClearance,
  type Provenance,
  type RightKind,
  type RightsDeclaration,
  type RightsState,
} from "@/contracts";
import { rightsRepositories } from "@/composition/rights";
import { getAuthContext } from "@/server/auth/context";
import type { RightsActionState } from "./action-state";

const RIGHTS_STATES: readonly RightsState[] = [
  "not_requested",
  "requested",
  "granted",
  "refused",
  "expired",
];

const CLEARANCE_STATUSES: readonly AssetClearance["status"][] = ["cleared", "replace", "missing"];

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const today = (): string => new Date().toISOString().slice(0, 10);

function declaredProvenance(note: string): Provenance {
  return {
    kind: "declared",
    sourceAsOf: isoDate(today()),
    note: note === "" ? "Declared by the operator in Crosscourse." : note,
  };
}

/**
 * Record or update ONE rights declaration for an edition.
 *
 * The id is derived from the edition and the right so that re-declaring the
 * same right updates the same row rather than growing a second, contradictory
 * one. Territory and term stay editable because a renegotiated grant genuinely
 * changes them.
 */
export async function upsertRightsDeclarationAction(
  _previous: RightsActionState,
  form: FormData,
): Promise<RightsActionState> {
  const action = "Record rights declaration";
  const editionId = text(form, "editionId");
  const right = text(form, "right") as RightKind;
  const territory = text(form, "territory").toUpperCase();
  const termFrom = text(form, "termFrom");
  const termTo = text(form, "termTo");
  const state = text(form, "state") as RightsState;
  const exclusive = text(form, "exclusive") === "on";
  const note = text(form, "note");

  if (editionId === "") return { action, error: "No edition was identified." };
  if (!RIGHT_KINDS.includes(right)) return { action, error: "Choose a right to declare." };
  if (!RIGHTS_STATES.includes(state)) return { action, error: "Choose a declared state." };
  if (territory.length < 1) return { action, error: "A declaration needs a territory." };
  if (!DATE_RE.test(termFrom) || !DATE_RE.test(termTo)) {
    return { action, error: "Both term dates must be YYYY-MM-DD." };
  }
  if (termTo < termFrom) return { action, error: "The term cannot end before it begins." };

  const ctx = await getAuthContext();
  const repos = rightsRepositories(ctx);

  const declaration: Omit<RightsDeclaration, "tenantId"> = {
    id: asId<"RightsDeclaration">(`rgt_${editionId}_${right}`),
    editionId: asId<"Edition">(editionId),
    right,
    territory,
    termFrom: isoDate(termFrom),
    termTo: isoDate(termTo),
    exclusive,
    state,
    provenance: declaredProvenance(note),
  };

  const outcome = await repos.rights.upsertDeclaration(ctx, declaration);
  if (!outcome.ok) {
    return { action, outcome: { ok: false, refusedBecause: outcome.refusedBecause, ...(outcome.detail === undefined ? {} : { detail: outcome.detail }) } };
  }
  revalidatePath(`/rights/${editionId}`);
  revalidatePath("/rights");
  return { action, outcome: { ok: true, value: null } };
}

/**
 * Record or update ONE asset clearance decision.
 *
 * `missing` is a legitimate value to record: it says a decision is still owed.
 * A `replace` with an empty plan stays unresolved, and the manifest says so
 * rather than quietly counting it as handled.
 */
export async function upsertAssetClearanceAction(
  _previous: RightsActionState,
  form: FormData,
): Promise<RightsActionState> {
  const action = "Record clearance decision";
  const editionId = text(form, "editionId");
  const sourceAssetId = text(form, "sourceAssetId");
  const status = text(form, "status") as AssetClearance["status"];
  const replacementPlan = text(form, "replacementPlan");
  const note = text(form, "note");

  if (editionId === "" || sourceAssetId === "") {
    return { action, error: "No edition or asset was identified." };
  }
  if (!CLEARANCE_STATUSES.includes(status)) {
    return { action, error: "Choose a clearance decision." };
  }

  const ctx = await getAuthContext();
  const repos = rightsRepositories(ctx);

  const clearance: Omit<AssetClearance, "tenantId"> = {
    id: asId<"AssetClearance">(`clr_${editionId}_${sourceAssetId}`),
    editionId: asId<"Edition">(editionId),
    sourceAssetId,
    status,
    ...(replacementPlan === "" ? {} : { replacementPlan }),
    provenance: declaredProvenance(note),
  };

  const outcome = await repos.rights.upsertClearance(ctx, clearance);
  if (!outcome.ok) {
    return { action, outcome: { ok: false, refusedBecause: outcome.refusedBecause, ...(outcome.detail === undefined ? {} : { detail: outcome.detail }) } };
  }
  revalidatePath(`/rights/${editionId}`);
  revalidatePath("/rights");
  return { action, outcome: { ok: true, value: null } };
}
