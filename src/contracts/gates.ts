/**
 * Crosscourse — feasibility gates. FROZEN in Wave 0.
 *
 * Gates are BOOLEAN, BLOCKING and evaluated at commit only. No gate contributes
 * to any score: mixing a blocker into a ranking number double-counts it, which
 * is exactly what the first draft of this design got wrong.
 *
 * Prospects are never blocked — blocking the top of the funnel would destroy
 * the screening tool.
 */
import type { ISOInstant, Money } from "./primitives";
import type { GateReasonCode } from "./reason-codes";

export type GateKind =
  | "rights"
  | "clearance"
  | "channel"
  | "compliance"
  | "partner"
  | "shelf_life";

export const GATE_KINDS: readonly GateKind[] = [
  "rights",
  "clearance",
  "channel",
  "compliance",
  "partner",
  "shelf_life",
];

export const GATE_LABEL: Readonly<Record<GateKind, string>> = {
  rights: "Rights",
  clearance: "Asset clearance",
  channel: "Channel eligibility",
  compliance: "Regulated claims",
  partner: "Local partner",
  shelf_life: "Shelf life",
};

export const GATE_QUESTION: Readonly<Record<GateKind, string>> = {
  rights: "Does the declared licence cover every right this production tier needs?",
  clearance: "Is every third-party asset cleared or scheduled for replacement?",
  channel: "Will the chosen channel accept an edition produced at this tier?",
  compliance: "Has a named reviewer signed off the regulated claims for this territory?",
  partner: "Is there at least one declared, contactable partner in this locale?",
  shelf_life: "Does the content outlive the payback window it needs?",
};

export type GateStatus = "pass" | "blocked";

export interface GateResult {
  readonly gate: GateKind;
  readonly status: GateStatus;
  /** From the registry in `reason-codes.ts`. Typed so an invented code is a
   *  compile error rather than a code-review convention. */
  readonly reasonCode: GateReasonCode;
  readonly reason: string;
  readonly unblockingAction?: string;
  readonly evidenceIds: readonly string[];
  readonly evaluatedAt: ISOInstant;
  readonly ruleSnapshotId?: string;
}

export interface GateReport {
  readonly editionId: string;
  readonly results: readonly GateResult[];
  /**
   * Whether the gates were assessed at all. Gates are commit-only, so a
   * PROSPECT report is neither a pass nor a block — and `allPass` alone reads
   * `false` there, which a UI would render as "blocked". Always branch on this
   * first; it is the difference between "we checked and it failed" and "we have
   * not checked yet".
   */
  readonly evaluated: boolean;
  readonly allPass: boolean;
  readonly blockedCount: number;
}

/* ------------------------------------------------- production quality gates */

/**
 * ONLY COMPUTABLE GATES SHIP. "Semantic drift" and "cultural adequacy" scoring
 * were deleted in review as unmeasurable from metadata; the quality bar for
 * those is a NAMED NATIVE REVIEWER SIGN-OFF, a human gate.
 */
export type QualityCheckKind =
  | "timing_fit"
  | "glossary_consistency"
  | "clearance_completeness"
  | "forbidden_claims_keyword"
  | "native_reviewer_signoff";

export const QUALITY_CHECK_LABEL: Readonly<Record<QualityCheckKind, string>> = {
  timing_fit: "Dub timing fit",
  glossary_consistency: "Glossary consistency",
  clearance_completeness: "Clearance completeness",
  forbidden_claims_keyword: "Forbidden-claims scan (keyword-level)",
  native_reviewer_signoff: "Native reviewer sign-off",
};

/** Rendered next to the keyword scan so nobody mistakes it for comprehension. */
export const FORBIDDEN_CLAIMS_SCOPE_NOTE =
  "Keyword-level only. This scan matches strings; it does not understand meaning. " +
  "A named native reviewer sign-off is the actual quality gate.";

export interface QualityCheckResult {
  readonly kind: QualityCheckKind;
  readonly status: "pass" | "warn" | "fail" | "pending";
  readonly measured?: number;
  readonly threshold?: number;
  readonly detail: string;
  readonly findings: readonly string[];
}

/* ----------------------------------------------------- production pipeline */

export type StageKind =
  | "source_ingest"
  | "transcript"
  | "glossary"
  | "translation"
  | "cultural_adaptation"
  | "timing_fit"
  | "voice"
  | "native_review"
  | "asset_replacement"
  | "qa_signoff"
  | "store_copy"
  | "pricing"
  | "launch";

export const PIPELINE_STAGES: readonly StageKind[] = [
  "source_ingest",
  "transcript",
  "glossary",
  "translation",
  "cultural_adaptation",
  "timing_fit",
  "voice",
  "native_review",
  "asset_replacement",
  "qa_signoff",
  "store_copy",
  "pricing",
  "launch",
];

export const STAGE_LABEL: Readonly<Record<StageKind, string>> = {
  source_ingest: "Source ingest",
  transcript: "Transcript",
  glossary: "Glossary",
  translation: "Translation",
  cultural_adaptation: "Cultural adaptation",
  timing_fit: "Timing fit",
  voice: "Voice",
  native_review: "Native review",
  asset_replacement: "Asset replacement",
  qa_signoff: "QA sign-off",
  store_copy: "Store copy",
  pricing: "Pricing",
  launch: "Launch",
};

export type StageStatus = "not_started" | "in_progress" | "blocked" | "done";

export interface PipelineStage {
  readonly id: string;
  readonly tenantId: string;
  readonly editionId: string;
  readonly kind: StageKind;
  readonly status: StageStatus;
  readonly ownerName?: string;
  readonly studioHours: number;
  readonly cost: Money;
  readonly slaDays: number;
  readonly startedAt?: ISOInstant;
  readonly completedAt?: ISOInstant;
  readonly note?: string;
}
