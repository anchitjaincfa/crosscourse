/**
 * Crosscourse — repository interfaces. FROZEN in Wave 0.
 *
 * Every method takes an AuthContext first. There is no unscoped read anywhere
 * in this product: tenancy and audience are enforced HERE, in the only layer
 * that touches storage.
 *
 * `WriteOutcome` exists because this deployment may run without a database. In
 * that case a write is REFUSED with a visible reason — it is never silently
 * accepted and dropped.
 */
import type { AuthContext } from "./auth";
import type {
  AssetClearance, Course, Edition, EditionId, LocaleMarket, OfferOwnership,
  Opportunity, OpportunityId, Partner, PartnerId, Reviewer, RightsDeclaration,
  SourceAsset, VoiceConsent,
} from "./domain";
import type { AssumptionSet, Experiment, ForecastSnapshot, VarianceCause } from "./forecast";
import type { PipelineStage } from "./gates";
import type {
  JournalEntry, LedgerEvent, LedgerEventId, PayoutState, ReconciliationResult, Statement,
} from "./ledger";
import type { RefusalReasonCode } from "./reason-codes";

export type WriteOutcome<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly refusedBecause: RefusalReasonCode; readonly detail?: string };

export const refused = <T>(code: RefusalReasonCode, detail?: string): WriteOutcome<T> =>
  ({ ok: false, refusedBecause: code, detail });
export const accepted = <T>(value: T): WriteOutcome<T> => ({ ok: true, value });

export interface CatalogRepository {
  listCourses(ctx: AuthContext): Promise<readonly Course[]>;
  getCourse(ctx: AuthContext, id: string): Promise<Course | null>;
  listSourceAssets(ctx: AuthContext, courseId: string): Promise<readonly SourceAsset[]>;
  listMarkets(ctx: AuthContext): Promise<readonly LocaleMarket[]>;
}

export interface OpportunityRepository {
  list(ctx: AuthContext, filter?: { stage?: Opportunity["stage"] }): Promise<readonly Opportunity[]>;
  get(ctx: AuthContext, id: OpportunityId): Promise<Opportunity | null>;
  create(ctx: AuthContext, input: Omit<Opportunity, "id" | "tenantId" | "createdAt">): Promise<WriteOutcome<Opportunity>>;
  commit(ctx: AuthContext, id: OpportunityId): Promise<WriteOutcome<Opportunity>>;
  archive(ctx: AuthContext, id: OpportunityId, reason: string): Promise<WriteOutcome<Opportunity>>;
}

export interface EditionRepository {
  list(ctx: AuthContext, filter?: { opportunityId?: OpportunityId }): Promise<readonly Edition[]>;
  get(ctx: AuthContext, id: EditionId): Promise<Edition | null>;
  upsert(ctx: AuthContext, edition: Omit<Edition, "tenantId">): Promise<WriteOutcome<Edition>>;
  listStages(ctx: AuthContext, editionId: EditionId): Promise<readonly PipelineStage[]>;
  updateStage(ctx: AuthContext, stage: PipelineStage): Promise<WriteOutcome<PipelineStage>>;
  getOwnership(ctx: AuthContext, editionId: EditionId): Promise<OfferOwnership | null>;
}

export interface RightsRepository {
  listDeclarations(ctx: AuthContext, editionId: EditionId): Promise<readonly RightsDeclaration[]>;
  upsertDeclaration(ctx: AuthContext, d: Omit<RightsDeclaration, "tenantId">): Promise<WriteOutcome<RightsDeclaration>>;
  listClearances(ctx: AuthContext, editionId: EditionId): Promise<readonly AssetClearance[]>;
  upsertClearance(ctx: AuthContext, c: Omit<AssetClearance, "tenantId">): Promise<WriteOutcome<AssetClearance>>;
  getVoiceConsent(ctx: AuthContext, editionId: EditionId): Promise<VoiceConsent | null>;
  upsertVoiceConsent(ctx: AuthContext, v: Omit<VoiceConsent, "tenantId">): Promise<WriteOutcome<VoiceConsent>>;
}

export interface PartnerRepository {
  list(ctx: AuthContext, filter?: { locale?: string }): Promise<readonly Partner[]>;
  get(ctx: AuthContext, id: PartnerId): Promise<Partner | null>;
  listReviewers(ctx: AuthContext, locale?: string): Promise<readonly Reviewer[]>;
}

export interface ForecastRepository {
  listSnapshots(ctx: AuthContext, opportunityId?: OpportunityId): Promise<readonly ForecastSnapshot[]>;
  getSnapshot(ctx: AuthContext, id: string): Promise<ForecastSnapshot | null>;
  freeze(ctx: AuthContext, snapshot: Omit<ForecastSnapshot, "tenantId">): Promise<WriteOutcome<ForecastSnapshot>>;
  listAssumptionSets(ctx: AuthContext): Promise<readonly AssumptionSet[]>;
  getAssumptionSet(ctx: AuthContext, id: string): Promise<AssumptionSet | null>;
  listExperiments(ctx: AuthContext): Promise<readonly Experiment[]>;
  recordVariance(ctx: AuthContext, snapshotId: string, cause: VarianceCause, note: string): Promise<WriteOutcome<void>>;
}

export interface LedgerRepository {
  listEvents(ctx: AuthContext, filter?: { editionId?: EditionId }): Promise<readonly LedgerEvent[]>;
  getEvent(ctx: AuthContext, id: LedgerEventId): Promise<LedgerEvent | null>;
  /** Idempotent on the full six-part TransactionKey of every line. */
  importEvents(ctx: AuthContext, events: readonly LedgerEvent[]): Promise<WriteOutcome<ImportSummary>>;
  listJournals(ctx: AuthContext, filter?: { editionId?: EditionId }): Promise<readonly JournalEntry[]>;
  listReconciliation(ctx: AuthContext, filter?: { editionId?: EditionId }): Promise<readonly ReconciliationResult[]>;
  listStatements(ctx: AuthContext): Promise<readonly Statement[]>;
  getStatement(ctx: AuthContext, id: string): Promise<Statement | null>;
  setPayoutState(ctx: AuthContext, statementId: string, state: PayoutState): Promise<WriteOutcome<Statement>>;
}

export interface ImportSummary {
  readonly received: number;
  readonly inserted: number;
  /** Re-importing the same file must produce inserted = 0 and duplicates = received. */
  readonly duplicates: number;
  readonly matched: number;
  readonly variance: number;
  readonly unvalidated: number;
}

export interface AuditRepository {
  list(ctx: AuthContext, limit?: number): Promise<readonly AuditEntry[]>;
  record(ctx: AuthContext, entry: Omit<AuditEntry, "id" | "tenantId" | "at" | "actor">): Promise<WriteOutcome<void>>;
}

export interface AuditEntry {
  readonly id: string;
  readonly tenantId: string;
  readonly at: string;
  readonly actor: string;
  readonly area: "rights" | "gate" | "money" | "approval" | "forecast" | "production";
  readonly action: string;
  readonly subjectId: string;
  readonly detail: string;
}

/** The whole storage surface. Composed once, per request, with an AuthContext. */
export interface Repositories {
  readonly catalog: CatalogRepository;
  readonly opportunities: OpportunityRepository;
  readonly editions: EditionRepository;
  readonly rights: RightsRepository;
  readonly partners: PartnerRepository;
  readonly forecasts: ForecastRepository;
  readonly ledger: LedgerRepository;
  readonly audit: AuditRepository;
  /** False when no database is configured: the app is in read-only demo mode. */
  readonly writable: boolean;
}
