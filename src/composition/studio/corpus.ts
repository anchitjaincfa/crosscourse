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
 *  2. `studioComplianceSignoffs(ctx, repos)` — the scoped sign-off reader. This
 *     used to be `complianceSignoffsFor`, a documented GAP: `CorpusProvider`
 *     had no `complianceSignoffs` field and `Repositories` no method returning
 *     one, so the rows were filtered out of `@/corpus` by hand here — and by a
 *     second, separate hand-filter in the rights layer. The gap is closed. The
 *     provider carries the rows, `complianceSignoffs(ctx)` in
 *     `@/server/repositories` is the one reader, and it resolves every edition
 *     through `editions.get` before returning anything.
 *
 * Every row served from here is SIMULATED. Nothing was scraped or observed.
 */
import type { AuthContext, PartnerRole, Repositories } from "@/contracts";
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
import {
  complianceSignoffs,
  createReadOnlyRepositories,
  type ComplianceSignoffRepository,
} from "@/server/repositories";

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
  complianceSignoffs: COMPLIANCE_SIGNOFFS,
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
 * The scoped sign-off reader for a studio surface, over the repository set the
 * surface is already using and the same corpus behind it.
 */
export function studioComplianceSignoffs(
  ctx: AuthContext,
  repos: Repositories,
): ComplianceSignoffRepository {
  return complianceSignoffs(ctx, { repos, corpus: STUDIO_CORPUS });
}

/** What used to be a gap note, kept as the record of how it was closed. */
export const SIGNOFF_SEAM_NOTE =
  "Named-reviewer sign-offs travel the ordinary scoped path: `CorpusProvider` carries a " +
  "`complianceSignoffs` collection and `complianceSignoffs(ctx)` in `@/server/repositories` " +
  "reads it, resolving each edition through `editions.get` first. Two surfaces previously " +
  "filtered `@/corpus` by hand in two different places; they no longer do.";
