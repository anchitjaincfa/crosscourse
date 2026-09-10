/**
 * THE CORPUS SEAM.
 *
 * `src/corpus/**` is built by a different agent on a different branch, so this
 * layer must never import it. Everything the storage layer needs from the
 * corpus arrives through this interface, injected at composition time. The
 * corpus package supplies an object satisfying `CorpusProvider`; nothing here
 * knows how it was produced.
 *
 * Every field is a plain readonly array of a type from `@/contracts`. No type
 * is redefined here.
 */
import type {
  AssetClearance, AuditEntry, ComplianceSignoff, Course, Edition, JournalEntry, LedgerEvent,
  LocaleMarket, OfferOwnership, Opportunity, Partner, PartnerRole,
  ReconciliationResult, Reviewer, RightsDeclaration, SourceAsset, Statement,
  VoiceConsent,
} from "@/contracts";
import type { AssumptionSet, Experiment, ForecastSnapshot } from "@/contracts";
import type { PipelineStage } from "@/contracts";

export interface CorpusTenant {
  readonly id: string;
  readonly name: string;
}

export interface CorpusUser {
  readonly id: string;
  readonly tenantId: string;
  readonly role: "operator" | "rights_holder" | "partner";
  readonly partyId?: string;
  readonly displayName: string;
}

/**
 * The audience-projection join, materialised by the corpus rather than inferred.
 * A rights_holder or partner reaches an edition — and everything hanging off it
 * — only through a row here.
 */
export interface CorpusEditionParty {
  readonly tenantId: string;
  readonly editionId: string;
  readonly partyId: string;
  readonly partyRole: PartnerRole;
}

export interface CorpusProvider {
  /** Stamped into snapshots. Comes from `CORPUS_VERSION` in the corpus package. */
  readonly corpusVersion: string;
  readonly tenants: readonly CorpusTenant[];
  readonly users: readonly CorpusUser[];
  readonly courses: readonly Course[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly markets: readonly LocaleMarket[];
  readonly opportunities: readonly Opportunity[];
  readonly editions: readonly Edition[];
  readonly editionParties: readonly CorpusEditionParty[];
  readonly pipelineStages: readonly PipelineStage[];
  readonly rightsDeclarations: readonly RightsDeclaration[];
  readonly assetClearances: readonly AssetClearance[];
  readonly voiceConsents: readonly VoiceConsent[];
  /**
   * Named-reviewer sign-offs on regulated claims.
   *
   * ADDED IN INTEGRATION. Before this field existed the rights and studio
   * surfaces each imported `COMPLIANCE_SIGNOFFS` from `@/corpus` directly,
   * bypassing the repository layer entirely. `ComplianceSignoff` is a
   * `@/contracts` type like every other field here; the scoped read over it is
   * `buildComplianceSignoffRepository` in `./repositories/core`.
   */
  readonly complianceSignoffs: readonly ComplianceSignoff[];
  readonly offerOwnership: readonly OfferOwnership[];
  readonly partners: readonly Partner[];
  readonly reviewers: readonly Reviewer[];
  readonly assumptionSets: readonly AssumptionSet[];
  readonly forecastSnapshots: readonly ForecastSnapshot[];
  readonly experiments: readonly Experiment[];
  readonly ledgerEvents: readonly LedgerEvent[];
  readonly journals: readonly JournalEntry[];
  readonly reconciliation: readonly ReconciliationResult[];
  readonly statements: readonly Statement[];
  readonly auditEntries: readonly AuditEntry[];
}

/**
 * The default provider: empty, and honest about it. A branch with no corpus
 * renders an empty read-only demo rather than fabricating data.
 */
export const EMPTY_CORPUS: CorpusProvider = {
  corpusVersion: "empty",
  tenants: [], users: [], courses: [], sourceAssets: [], markets: [],
  opportunities: [], editions: [], editionParties: [], pipelineStages: [],
  rightsDeclarations: [], assetClearances: [], voiceConsents: [],
  complianceSignoffs: [],
  offerOwnership: [], partners: [], reviewers: [], assumptionSets: [],
  forecastSnapshots: [], experiments: [], ledgerEvents: [], journals: [],
  reconciliation: [], statements: [], auditEntries: [],
};

let injected: CorpusProvider = EMPTY_CORPUS;

/**
 * Integration wires the real corpus in exactly once, at module init:
 *
 *     import { crosscourseCorpus } from "@/corpus";
 *     setCorpusProvider(crosscourseCorpus);
 *
 * Nothing under `src/server` ever imports `@/corpus` directly.
 */
export function setCorpusProvider(provider: CorpusProvider): void {
  injected = provider;
}

export function getCorpusProvider(): CorpusProvider {
  return injected;
}

/** Test seam. */
export function resetCorpusProvider(): void {
  injected = EMPTY_CORPUS;
}
