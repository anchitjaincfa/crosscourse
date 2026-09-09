/**
 * Which repository set the export surfaces read from.
 *
 * The corpus reaches storage through an injected `CorpusProvider`, wired once
 * by the integration owner. On a branch where that wiring has not landed the
 * provider is the empty one, and an export page would render four empty tables
 * with no explanation — which reads as a broken deployment rather than as an
 * unwired seam.
 *
 * So: if a database is configured, or a corpus has been injected, use the real
 * `repositories(ctx)` and nothing here applies. Only when BOTH are absent does
 * this module compose a read-only repository set over the simulated corpus, and
 * `usingLocalDemoCorpus` reports that it did so, so the page can say it out
 * loud instead of passing fixtures off as the workspace.
 *
 * This changes no scoping. `createReadOnlyRepositories` builds exactly the same
 * tenant- and audience-filtered repository objects; the only difference is where
 * the rows came from. UI hiding is not authorization, and neither is this.
 */
import type { AuthContext, Repositories } from "@/contracts";
import { CORPUS_VERSION } from "@/contracts";
import {
  ASSET_CLEARANCES,
  ASSUMPTION_SETS,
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
  VOICE_CONSENTS,
} from "@/corpus";
import { FIXTURE_CORPUS, isDatabaseConfigured, repositories } from "@/server";
import { getCorpusProvider, type CorpusProvider } from "@/server/corpus-provider";
import { createReadOnlyRepositories } from "@/server/repositories";

/**
 * The simulated corpus, shaped as a provider.
 *
 * Entities come from `@/corpus`. The ledger, journals, reconciliation,
 * statements, tenants, users and the edition-party projection come from the
 * server's canonical fixture, because the corpus holds a sales HISTORY of
 * import rows rather than posted ledger events — turning those into events is
 * an import, not a fixture, and inventing them here would be fabrication.
 */
export const SITE_DEMO_CORPUS: CorpusProvider = {
  ...FIXTURE_CORPUS,
  corpusVersion: CORPUS_VERSION,
  courses: COURSES,
  sourceAssets: SOURCE_ASSETS,
  markets: MARKETS,
  opportunities: OPPORTUNITIES,
  editions: EDITIONS,
  pipelineStages: PIPELINE_STAGE_ROWS,
  rightsDeclarations: RIGHTS_DECLARATIONS,
  assetClearances: ASSET_CLEARANCES,
  voiceConsents: VOICE_CONSENTS,
  offerOwnership: OFFER_OWNERSHIP,
  partners: PARTNERS,
  reviewers: REVIEWERS,
  assumptionSets: ASSUMPTION_SETS,
};

/** True when nothing has been wired in and the local demo corpus is standing in. */
export function usingLocalDemoCorpus(): boolean {
  if (isDatabaseConfigured()) return false;
  return getCorpusProvider().courses.length === 0;
}

/** The repository set an export surface should read. Always tenant- and role-scoped. */
export function exportRepositories(ctx: AuthContext): Repositories {
  if (!usingLocalDemoCorpus()) return repositories(ctx);
  return createReadOnlyRepositories(ctx, SITE_DEMO_CORPUS);
}
