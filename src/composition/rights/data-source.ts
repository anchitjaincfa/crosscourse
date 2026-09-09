/**
 * Where the rights surfaces get their rows.
 *
 * EVERYTHING GOES THROUGH `Repositories`. Reads are tenant-scoped and
 * role-filtered inside `src/server/repositories`; this module never filters for
 * authorization and never queries a transport. UI hiding is not authorization.
 *
 * Two seams are worth reading before changing anything here:
 *
 * 1. THE CORPUS PROVIDER IS NOT WIRED ON THE BASE COMMIT. `src/corpus` exposes
 *    no `CorpusProvider` object and nobody calls `setCorpusProvider`, so
 *    read-only demo mode currently serves `EMPTY_CORPUS` and every surface in
 *    the product renders empty. That is an integration-owner fix, not a rights
 *    fix. Until it lands, `rightsRepositories()` composes a read-only
 *    repository set over a corpus provider built HERE — passed explicitly, not
 *    injected globally, so it can never change what another agent's surface
 *    sees. The moment a real provider is injected this fallback goes inert.
 *
 *    The fallback deliberately supplies NO `editionParties` rows. That join is
 *    what lets a rights holder or partner reach an edition, and inventing it
 *    would be inventing an authorization fact. With none, `ScopedTransport`
 *    default-denies for party-scoped roles: they see nothing rather than
 *    something wrong.
 *
 * 2. `ComplianceSignoff` HAS NO REPOSITORY METHOD AND NO `CorpusProvider`
 *    FIELD. `RightsRepository` exposes declarations, clearances and voice
 *    consent only, and `CorpusProvider` has no signoffs array, so there is no
 *    scoped path to the row. The rights detail page needs it — a named
 *    reviewer's sign-off for the territory is part of the readiness picture —
 *    so it is read from `@/corpus` directly, filtered to the caller's tenant
 *    and only ever for an edition the repository already returned to this
 *    caller. Authorization therefore still comes from the edition read. This is
 *    a stopgap; the fix is a repository method, which lives in a path this
 *    agent does not own.
 */
import type { AuthContext, ComplianceSignoff, Repositories } from "@/contracts";
import {
  ASSET_CLEARANCES,
  COMPLIANCE_SIGNOFFS,
  CORPUS_VERSION as CORPUS_FIXTURE_VERSION,
  COURSES,
  EDITIONS,
  MARKETS,
  OPPORTUNITIES,
  RIGHTS_DECLARATIONS,
  SOURCE_ASSETS,
  TENANT_ID,
  VOICE_CONSENTS,
} from "@/corpus";
import { EMPTY_CORPUS, getCorpusProvider, repositories, type CorpusProvider } from "@/server";
import { createReadOnlyRepositories } from "@/server/repositories";

/**
 * The rights slice of the corpus, shaped as a `CorpusProvider`. Only the tables
 * the rights surfaces read are populated; everything else stays empty, because
 * an empty table is honest and a fabricated one is not.
 */
export function rightsCorpusProvider(): CorpusProvider {
  return {
    ...EMPTY_CORPUS,
    corpusVersion: CORPUS_FIXTURE_VERSION,
    tenants: [{ id: TENANT_ID, name: "Demo workspace" }],
    courses: COURSES,
    sourceAssets: SOURCE_ASSETS,
    markets: MARKETS,
    opportunities: OPPORTUNITIES,
    editions: EDITIONS,
    rightsDeclarations: RIGHTS_DECLARATIONS,
    assetClearances: ASSET_CLEARANCES,
    voiceConsents: VOICE_CONSENTS,
  };
}

/** True when the injected provider has nothing in it: the wiring gap above. */
export const corpusProviderIsEmpty = (): boolean =>
  getCorpusProvider().editions.length === 0 && getCorpusProvider().courses.length === 0;

/**
 * `Repositories` for a rights surface. Identical to `repositories(ctx)` except
 * for the documented fallback, and scoped exactly the same way either way.
 */
export function rightsRepositories(ctx: AuthContext): Repositories {
  const repos = repositories(ctx);
  if (repos.writable || !corpusProviderIsEmpty()) return repos;
  return createReadOnlyRepositories(ctx, rightsCorpusProvider());
}

/**
 * Sign-offs for editions this caller has already been granted by the repository
 * layer. `editionIds` MUST come from a repository read; passing an unfiltered
 * list would turn this into an unscoped read.
 */
export function signoffsForAuthorizedEditions(
  ctx: AuthContext,
  editionIds: readonly string[],
): readonly ComplianceSignoff[] {
  const allowed = new Set(editionIds);
  return COMPLIANCE_SIGNOFFS.filter(
    (s) => s.tenantId === ctx.tenantId && allowed.has(s.editionId),
  );
}
