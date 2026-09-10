/**
 * THE CORPUS WIRING, done once and defensively.
 *
 * `src/server/corpus-provider.ts` is an injection seam whose default is
 * `EMPTY_CORPUS`, and on the base commit NOTHING calls `setCorpusProvider`. A
 * page that read the repositories without this module would render an empty
 * console and look broken rather than read-only.
 *
 * Composition is allowed to see both `@/corpus` and `@/server`, so the wiring
 * belongs here until the integration owner moves it into a shared bootstrap.
 * Two properties keep it safe while six Wave-2 agents land in parallel:
 *
 *  1. It is IDEMPOTENT and FIRST-WRITER-WINS: it injects only while the
 *     installed provider is still the empty default. If integration (or another
 *     surface) has already wired a provider, this module leaves it alone.
 *  2. It injects a provider, never rows. Every read on every page still goes
 *     through `repositories(ctx)`, so tenancy and audience filtering are
 *     untouched. UI hiding is not authorization, and neither is this file.
 *
 * TODO(integration): move this call into a single server bootstrap and delete
 * this file. It is here because the seam exists and nobody had claimed it.
 */
import * as corpus from "@/corpus";
import { DEMO_IDENTITIES } from "@/server/auth/identities";
import {
  getCorpusProvider,
  setCorpusProvider,
  type CorpusProvider,
  type CorpusUser,
} from "@/server/corpus-provider";

const users: readonly CorpusUser[] = DEMO_IDENTITIES.map((identity) => ({
  id: identity.userId,
  tenantId: identity.tenantId,
  role: identity.role,
  ...(identity.partyId === undefined ? {} : { partyId: identity.partyId }),
  displayName: identity.displayName,
}));

/**
 * The corpus, expressed as the seam's interface.
 *
 * Collections the corpus package does not model are empty ARRAYS, not invented
 * rows: an empty list is honest, fabricated ledger data would not be.
 *
 * `editionParties` is empty on purpose. It is the audience-projection join, and
 * the corpus declares no party-to-edition mapping. Leaving it empty means a
 * `rights_holder` or `partner` identity reaches ZERO rows through the scoped
 * transport — deny by default, which is the correct failure direction. The
 * opportunity desk is an operator surface (`opportunity.read` is an operator
 * capability) and says so on screen rather than quietly showing less.
 */
export const CROSSCOURSE_CORPUS: CorpusProvider = {
  corpusVersion: corpus.CORPUS_VERSION,
  tenants: [{ id: corpus.TENANT_ID, name: "Crosscourse demo workspace" }],
  users,
  courses: corpus.COURSES,
  sourceAssets: corpus.SOURCE_ASSETS,
  markets: corpus.MARKETS,
  opportunities: corpus.OPPORTUNITIES,
  editions: corpus.EDITIONS,
  editionParties: [],
  pipelineStages: corpus.PIPELINE_STAGE_ROWS,
  rightsDeclarations: corpus.RIGHTS_DECLARATIONS,
  assetClearances: corpus.ASSET_CLEARANCES,
  voiceConsents: corpus.VOICE_CONSENTS,
  complianceSignoffs: corpus.COMPLIANCE_SIGNOFFS,
  offerOwnership: corpus.OFFER_OWNERSHIP,
  partners: corpus.PARTNERS,
  reviewers: corpus.REVIEWERS,
  assumptionSets: corpus.ASSUMPTION_SETS,
  forecastSnapshots: [],
  experiments: [],
  ledgerEvents: [],
  journals: [],
  reconciliation: [],
  statements: [],
  auditEntries: [],
};

let attempted = false;

/** Idempotent. Call it at the top of every entry point that reads storage. */
export function ensureCorpusWired(): void {
  if (attempted) return;
  attempted = true;
  if (getCorpusProvider().corpusVersion === "empty") {
    setCorpusProvider(CROSSCOURSE_CORPUS);
  }
}
