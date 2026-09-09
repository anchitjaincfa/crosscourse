/**
 * The studio's storage seam.
 *
 * Two things live here and nothing else:
 *
 *  1. `studioRepositories(ctx)` — the ONLY way this surface reaches data. With a
 *     database configured it is the ordinary `repositories(ctx)`; without one it
 *     is the read-only set, explicitly fed the simulated corpus. Note what it is
 *     NOT: it does not call `setCorpusProvider`, because that is process-global
 *     state and eight parallel agents mutating it at module-import time is a
 *     race nobody can debug. The provider is passed by value, per request.
 *     Integration should hoist this wiring into `src/server`; until it does,
 *     every Wave-2 surface needs its own copy and this is the studio's.
 *
 *  2. `complianceSignoffsFor` — a documented GAP, not a shortcut. `CorpusProvider`
 *     has no `complianceSignoffs` field and `Repositories` has no method that
 *     returns one, so the sign-off rows cannot travel the normal scoped path.
 *     Callers must pass edition ids the repository ALREADY returned for this
 *     AuthContext, so the audience projection still decides what is visible; the
 *     lookup only answers "for an edition you may see, who signed".
 *
 * Every row served from here is SIMULATED. Nothing was scraped or observed.
 */
import type {
  AuthContext,
  ComplianceSignoff,
  PartnerRole,
  Repositories,
} from "@/contracts";
import {
  ASSET_CLEARANCES,
  ASSUMPTION_SETS,
  CANONICAL_EDITION_ID,
  COMPLIANCE_SIGNOFFS,
  CORPUS_VERSION,
  COURSES,
  EDITIONS,
  MARKETS,
  OFFER_OWNERSHIP,
  OPPORTUNITIES,
  PARTNERS,
  PIPELINE_STAGE_ROWS,
  REVIEWERS,
  RIGHTS_DECLARATIONS,
  SOURCE_ASSETS,
  TENANT_ID,
  VOICE_CONSENTS,
} from "@/corpus";
import type { CorpusEditionParty, CorpusProvider } from "@/server";
import { DEMO_IDENTITIES, storageIsWritable, repositories } from "@/server";
import { createReadOnlyRepositories } from "@/server/repositories";

/**
 * The audience-projection join. The corpus does not materialise one, so the two
 * party-scoped demo identities are attached to the canonical edition — the same
 * pairing `src/server/corpus-fixture.ts` uses, so a role switch demonstrates the
 * projection instead of showing a blank page. Every other edition is
 * operator-only by default deny, which is the safe direction.
 */
const EDITION_PARTIES: readonly CorpusEditionParty[] = DEMO_IDENTITIES.flatMap((i) => {
  if (i.partyId === undefined) return [];
  const partyRole: PartnerRole = i.role === "rights_holder" ? "rights_holder" : "seller";
  return [
    {
      tenantId: TENANT_ID,
      editionId: CANONICAL_EDITION_ID,
      partyId: i.partyId,
      partyRole,
    },
  ];
});

/** The simulated corpus, in the shape the storage layer consumes. */
export const STUDIO_CORPUS: CorpusProvider = {
  corpusVersion: CORPUS_VERSION,
  tenants: [{ id: TENANT_ID, name: "Crosscourse Demo" }],
  users: DEMO_IDENTITIES.map((i) => ({
    id: i.userId,
    tenantId: i.tenantId,
    role: i.role,
    ...(i.partyId === undefined ? {} : { partyId: i.partyId }),
    displayName: i.displayName,
  })),
  courses: COURSES,
  sourceAssets: SOURCE_ASSETS,
  markets: MARKETS,
  opportunities: OPPORTUNITIES,
  editions: EDITIONS,
  editionParties: EDITION_PARTIES,
  pipelineStages: PIPELINE_STAGE_ROWS,
  rightsDeclarations: RIGHTS_DECLARATIONS,
  assetClearances: ASSET_CLEARANCES,
  voiceConsents: VOICE_CONSENTS,
  offerOwnership: OFFER_OWNERSHIP,
  partners: PARTNERS,
  reviewers: REVIEWERS,
  assumptionSets: ASSUMPTION_SETS,
  forecastSnapshots: [],
  experiments: [],
  ledgerEvents: [],
  journals: [],
  reconciliation: [],
  statements: [],
  auditEntries: [],
};

/** Tenant- and audience-scoped storage for every studio surface. */
export function studioRepositories(ctx: AuthContext): Repositories {
  if (storageIsWritable()) return repositories(ctx);
  return createReadOnlyRepositories(ctx, STUDIO_CORPUS);
}

/**
 * Sign-off rows for editions the caller has ALREADY been granted by the
 * repository. See the gap note at the top of this file.
 */
export function complianceSignoffsFor(
  visibleEditionIds: readonly string[],
): readonly ComplianceSignoff[] {
  const allowed = new Set(visibleEditionIds);
  return COMPLIANCE_SIGNOFFS.filter((s) => allowed.has(s.editionId));
}

/** The one sentence that says why the sign-off lookup is not a repository call. */
export const SIGNOFF_SEAM_NOTE =
  "Named-reviewer sign-offs are read from the simulated corpus rather than a repository: " +
  "`Repositories` exposes no sign-off method and `CorpusProvider` carries no sign-off " +
  "collection. The lookup is restricted to editions this session's repository already " +
  "returned, so the audience projection still decides what is visible.";
