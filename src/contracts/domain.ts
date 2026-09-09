/**
 * Crosscourse — domain entities. FROZEN in Wave 0.
 *
 * Scope discipline: Crosscourse records what an operator DECLARES. It makes no
 * legal, tax or accounting determination. Every type below that touches rights
 * or tax is a declaration with provenance, never a conclusion.
 */
import type { Id, ISODate, ISOInstant, Money, Ppm, Provenance } from "./primitives";

export type TenantId = Id<"Tenant">;
export type UserId = Id<"User">;
export type CourseId = Id<"Course">;
export type OpportunityId = Id<"Opportunity">;
export type EditionId = Id<"Edition">;
export type PartnerId = Id<"Partner">;
export type PartyId = Id<"Party">;
export type ReviewerId = Id<"Reviewer">;
export type ForecastSnapshotId = Id<"ForecastSnapshot">;
export type AssumptionSetId = Id<"AssumptionSet">;
export type RuleSnapshotId = Id<"RuleSnapshot">;

/* ------------------------------------------------------------------ source */

/** How fast the content loses value. Drives the shelf-life gate. */
export type DecayClass = "slow" | "medium" | "fast";
export const DECAY_HALF_LIFE_MONTHS: Readonly<Record<DecayClass, number>> = {
  slow: 60,
  medium: 24,
  fast: 9,
};

export type SourcePlatform = "udemy" | "teachable" | "independent";

export interface Course {
  readonly id: CourseId;
  readonly title: string;
  readonly instructor: string;
  readonly sourcePlatform: SourcePlatform;
  /** Operator-recorded source version. Bumping it flags editions for re-sync. */
  readonly sourceVersion: string;
  readonly category: string;
  readonly decayClass: DecayClass;
  readonly runtimeMinutes: number;
  readonly lectureCount: number;
  readonly reviewCount: number;
  readonly rating: number;
  readonly listPrice: Money;
  readonly existingLocales: readonly string[];
  /** Locales where an edition exists but is subtitle-only or poorly rated. */
  readonly thinLocales: readonly string[];
  /** Categories whose claims are regulated in some territories. */
  readonly regulatedClaims: boolean;
  readonly provenance: Provenance;
}

/** A source asset embedded in the course that may not be sublicensable. */
export interface SourceAsset {
  readonly id: string;
  readonly courseId: CourseId;
  readonly kind: "stock_image" | "music" | "code_sample" | "guest_appearance" | "font" | "dataset";
  readonly description: string;
  readonly sublicensable: "yes" | "no" | "unknown";
}

/* ------------------------------------------------------------------ market */

export interface LocaleMarket {
  readonly locale: string;
  readonly displayName: string;
  readonly language: string;
  readonly country: string;
  readonly currency: string;
  /** Length expansion vs. English. Spanish ~1.22 => a dub script overruns. */
  readonly expansionFactor: number;
  readonly learnerPopulation: number;
  /** Purchasing-power index vs. US = 1.0. A declared assumption, not a forecast. */
  readonly ppIndex: number;
  readonly searchDemandIndex: number;
  readonly demandTrendPpm: Ppm;
  readonly nativeCompetitorCount: number;
  readonly paymentMethods: readonly string[];
  readonly provenance: Provenance;
}

/* ----------------------------------------------------------- opportunities */

/**
 * Two-stage pipeline. The distinction is load-bearing:
 *  - prospect  : rights NOT secured. P(close)=q is sampled, diligence cost D is
 *                incurred either way, gates are NOT evaluated, and ranking uses
 *                EXPECTED contribution (P50 collapses to -D when q < 0.5).
 *  - committed : rights secured. q=1, D=0 (sunk), all gates must pass, ranking
 *                uses P50 contribution.
 */
export type OpportunityStage = "prospect" | "committed" | "archived";

export interface Opportunity {
  readonly id: OpportunityId;
  readonly tenantId: TenantId;
  readonly courseId: CourseId;
  readonly locale: string;
  readonly stage: OpportunityStage;
  readonly assumptionSetId: AssumptionSetId;
  readonly title: string;
  readonly createdAt: ISOInstant;
  readonly committedAt?: ISOInstant;
  readonly archivedReason?: string;
}

/* --------------------------------------------------------------- editions */

/**
 * Production tier and distribution channel are ONE coupled decision, not two:
 * a channel can reject a tier (see the channel gate).
 */
export type ProductionTier = "subtitles" | "ai_dub" | "localized_assets" | "native_record";
export const PRODUCTION_TIERS: readonly ProductionTier[] = [
  "subtitles",
  "ai_dub",
  "localized_assets",
  "native_record",
];
export const TIER_LABEL: Readonly<Record<ProductionTier, string>> = {
  subtitles: "Subtitles only",
  ai_dub: "AI dub",
  localized_assets: "AI dub + localized assets",
  native_record: "Native re-record",
};

export type Channel = "hotmart_marketplace" | "udemy_subscriptions" | "udemy_marketplace" | "direct";
export const CHANNEL_LABEL: Readonly<Record<Channel, string>> = {
  hotmart_marketplace: "Hotmart marketplace",
  udemy_subscriptions: "Udemy Subscriptions Program",
  udemy_marketplace: "Udemy marketplace",
  direct: "Direct / owned",
};

export type EditionStatus =
  | "planned"
  | "in_production"
  | "in_review"
  | "ready"
  | "launched"
  | "paused";

export interface Edition {
  readonly id: EditionId;
  readonly tenantId: TenantId;
  readonly opportunityId: OpportunityId;
  readonly tier: ProductionTier;
  readonly channel: Channel;
  /** Source version this edition was produced from. Drift => re-sync queue. */
  readonly sourceVersion: string;
  readonly status: EditionStatus;
  readonly launchedOn?: ISODate;
}

/* ----------------------------------------------------------------- rights */

/**
 * RIGHTS ARE DECLARATIONS, NOT CONCLUSIONS.
 * This is a rights-provenance / readiness map. It does not adjudicate chain of
 * title, accept binary uploads, or determine whether a licence is valid.
 */
export type RightKind =
  | "translate"
  | "adapt"
  | "dub"
  | "synthetic_voice"
  | "likeness"
  | "marketing_excerpts"
  | "trademark"
  | "sublicense_coproducer";

export const RIGHT_KINDS: readonly RightKind[] = [
  "translate",
  "adapt",
  "dub",
  "synthetic_voice",
  "likeness",
  "marketing_excerpts",
  "trademark",
  "sublicense_coproducer",
];
export const RIGHT_LABEL: Readonly<Record<RightKind, string>> = {
  translate: "Translate",
  adapt: "Adapt",
  dub: "Dub",
  synthetic_voice: "Synthetic voice",
  likeness: "Instructor likeness",
  marketing_excerpts: "Marketing excerpts",
  trademark: "Trademark use",
  sublicense_coproducer: "Sublicense to co-producer",
};

/** Which rights each production tier actually requires. */
export const TIER_REQUIRED_RIGHTS: Readonly<Record<ProductionTier, readonly RightKind[]>> = {
  subtitles: ["translate"],
  ai_dub: ["translate", "adapt", "dub", "synthetic_voice"],
  localized_assets: ["translate", "adapt", "dub", "synthetic_voice"],
  native_record: ["translate", "adapt", "likeness"],
};

export type RightsState = "not_requested" | "requested" | "granted" | "refused" | "expired";

export interface RightsDeclaration {
  readonly id: Id<"RightsDeclaration">;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  readonly right: RightKind;
  readonly territory: string;
  readonly termFrom: ISODate;
  readonly termTo: ISODate;
  readonly exclusive: boolean;
  readonly state: RightsState;
  readonly provenance: Provenance;
  /** Metadata + external URL + digest only. No binary ingestion, ever. */
  readonly attachment?: AttachmentRef;
}

/** Reference to evidence held elsewhere. Crosscourse stores no binaries. */
export interface AttachmentRef {
  readonly label: string;
  readonly externalUrl: string;
  readonly sha256?: string;
  readonly recordedAt: ISOInstant;
}

export interface AssetClearance {
  readonly id: Id<"AssetClearance">;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  readonly sourceAssetId: string;
  readonly status: "cleared" | "replace" | "missing";
  readonly replacementPlan?: string;
  readonly provenance: Provenance;
}

/** Recorded separately because synthetic voice is its own consent question. */
export interface VoiceConsent {
  readonly id: Id<"VoiceConsent">;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  readonly subjectName: string;
  readonly state: "not_requested" | "requested" | "granted" | "refused";
  readonly scopeNote: string;
  readonly provenance: Provenance;
  readonly attachment?: AttachmentRef;
}

/* --------------------------------------------------------------- partners */

export type PartnerRole = "seller" | "co_producer" | "affiliate" | "rights_holder";

export interface Partner {
  readonly id: PartnerId;
  readonly tenantId: TenantId;
  readonly name: string;
  readonly locale: string;
  readonly roles: readonly PartnerRole[];
  readonly contactable: boolean;
  /**
   * DECLARED attributes only. There is no conversion score and no match
   * percentage anywhere in this product; a checklist whose components are all
   * visible is the only ranking aid.
   */
  readonly declaredAudience: number;
  readonly categoryCredibility: readonly string[];
  readonly paymentRails: readonly string[];
  readonly disputeHistoryNote?: string;
  readonly evidence: readonly Provenance[];
}

/**
 * A named reviewer's sign-off on a regulated-claims edition, for one territory.
 *
 * This type exists because two Wave-1 agents independently invented DIFFERENT
 * representations of the same fact — one a standalone record, the other a
 * completed `native_review` pipeline stage. Both compiled, both passed their own
 * tests, and wired together the compliance gate would have seen no sign-offs at
 * all and blocked every regulated edition. Vocabulary belongs here, once.
 *
 * It records a declaration. It is not a legal or regulatory determination.
 */
export interface ComplianceSignoff {
  readonly id: Id<"ComplianceSignoff">;
  readonly tenantId: TenantId;
  readonly editionId: EditionId;
  /** Must be non-empty: an anonymous sign-off is not a sign-off. */
  readonly reviewerName: string;
  readonly reviewerId?: ReviewerId;
  readonly territory: string;
  readonly signedAt: ISOInstant;
  readonly note?: string;
}

export interface Reviewer {
  readonly id: ReviewerId;
  readonly tenantId: TenantId;
  readonly name: string;
  readonly locale: string;
  readonly specialisms: readonly string[];
  readonly hourlyRate: Money;
  readonly slaDays: number;
}

/** Who is actually responsible for what once the edition is live. */
export interface OfferOwnership {
  readonly editionId: EditionId;
  readonly producerOfRecord: string;
  readonly checkoutOwner: string;
  readonly attributionOwner: string;
  readonly couponOwner: string;
  readonly pixelOwner: string;
  readonly learnerSupportOwner: string;
  readonly instructorQaOwner: string;
  readonly refundHandler: string;
}
