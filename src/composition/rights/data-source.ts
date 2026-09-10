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
 2. `ComplianceSignoff` NOW HAS A `CorpusProvider` FIELD AND A SCOPED READER.
 *    It did not when this surface was built, so sign-offs were read from
 *    `@/corpus` here — tenant-filtered by hand, but bypassing the repository
 *    layer, and duplicated by a second hand-filter in the studio layer. That
 *    stopgap is gone: `complianceSignoffs(ctx)` in `@/server/repositories` is
 *    the one reader, and it resolves the edition through `editions.get` before
 *    returning a row, so authorization is the repository's as it should be.
 */
import type { AuthContext, Repositories } from "@/contracts";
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
import {
  complianceSignoffs,
  createReadOnlyRepositories,
  type ComplianceSignoffRepository,
} from "@/server/repositories";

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
    complianceSignoffs: COMPLIANCE_SIGNOFFS,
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
 * The scoped sign-off reader for a rights surface, over the same repository set
 * and the same corpus the surface is reading everything else from.
 *
 * Nothing here filters by hand any more. `listComplianceSignoffs` resolves the
 * edition through `editions.get` first, so a caller who cannot reach the
 * edition gets an empty list rather than a row that was merely hidden.
 */
export function rightsComplianceSignoffs(
  ctx: AuthContext,
  repos: Repositories = rightsRepositories(ctx),
): ComplianceSignoffRepository {
  return complianceSignoffs(ctx, { repos, corpus: rightsCorpus() });
}

/** The provider the surface is actually reading: injected when one exists. */
export const rightsCorpus = (): CorpusProvider =>
  corpusProviderIsEmpty() ? rightsCorpusProvider() : getCorpusProvider();
