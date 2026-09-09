/**
 * Crosscourse — forecasting contracts. FROZEN in Wave 0.
 *
 * Reporting discipline (all four survived four rounds of adversarial review):
 *  1. THREE SEPARATE NUMBERS, never blended: P50 contribution, P(loss), and
 *     P90 peak working capital. "Risk-adjusted P50" does not exist; a median
 *     is not risk-adjusted.
 *  2. EVIDENCE WIDENS INTERVALS. Each input's own grade sets its kappa or PERT
 *     spread. There is deliberately NO aggregate grade fed back into any
 *     distribution — that would be circular.
 *  3. PROSPECTS RANK BY EXPECTED CONTRIBUTION, not P50: with q < 0.5 the median
 *     collapses to -D for every prospect and the ranking becomes meaningless.
 *     Committed editions rank by P50.
 *  4. A FORECAST IS FROZEN AT COMMIT: canonical input JSON + canonical rule
 *     JSON + a SHA-256 digest. Later corpus edits can never reprice it.
 */
import type { AssumptionSetId, EditionId, ForecastSnapshotId, OpportunityId, TenantId } from "./domain";
import type { RuleSnapshotId } from "./domain";
import type { EvidenceGrade, ISODate, ISOInstant, Money, Ppm, Provenance } from "./primitives";

/** A single uncertain input, with the evidence behind it. */
export type UncertainInput =
  | {
      readonly id: string;
      readonly label: string;
      readonly kind: "rate";
      /** Mean of a Beta. Width comes from the grade, via kappa. */
      readonly mean: number;
      readonly grade: EvidenceGrade;
      readonly provenance: Provenance;
    }
  | {
      readonly id: string;
      readonly label: string;
      readonly kind: "pert";
      readonly low: number;
      readonly mode: number;
      readonly high: number;
      readonly grade: EvidenceGrade;
      readonly provenance: Provenance;
      /** Physical domain; widened bounds are clamped to it. */
      readonly domain?: readonly [number, number];
    }
  | {
      readonly id: string;
      readonly label: string;
      readonly kind: "lognormal";
      /** Requires p50 > 0 and p90 >= p50. */
      readonly p50: number;
      readonly p90: number;
      readonly grade: EvidenceGrade;
      readonly provenance: Provenance;
    }
  | {
      readonly id: string;
      readonly label: string;
      readonly kind: "categorical";
      readonly options: readonly { readonly value: number; readonly weight: number }[];
      readonly grade: EvidenceGrade;
      readonly provenance: Provenance;
    }
  | {
      readonly id: string;
      readonly label: string;
      readonly kind: "fixed";
      readonly value: number;
      readonly grade: EvidenceGrade;
      readonly provenance: Provenance;
    };

/** Named, versioned bundle of assumptions. Immutable once a forecast freezes it. */
export interface AssumptionSet {
  readonly id: AssumptionSetId;
  readonly tenantId: TenantId;
  readonly name: string;
  readonly version: number;
  readonly createdAt: ISOInstant;
  readonly inputs: readonly UncertainInput[];
  readonly notes?: string;
}

/** Deterministic costs, all in reporting currency minor units. */
export interface CostInputs {
  /** Rights pursuit / diligence. Incurred whether or not the deal closes.
   *  MUST be zero for a committed forecast: at that point it is sunk. */
  readonly diligence: Money;
  readonly minimumGuarantee: Money;
  readonly setup: Money;
  readonly productionLines: readonly {
    readonly code: string;
    readonly label: string;
    readonly quantity: number;
    readonly unitRate: Money;
  }[];
  readonly qaHours: number;
  readonly qaHourlyRate: Money;
  readonly assetReplacement: Money;
  readonly monthlyMarketingSpend: Money;
  readonly supportCostPerLearner: Money;
  readonly monthlyOps: Money;
  readonly monthlyRefresh: Money;
}

export interface FunnelInputs {
  /** Paid and owned funnels are DISJOINT partitions. CAC and conversion are
   *  never both sampled for the same funnel — that double-counts uncertainty. */
  readonly monthlyOwnedVisits: number;
  readonly listPrice: Money;
  readonly studioHours: number;
}

export interface ForecastRequest {
  readonly tenantId: TenantId;
  readonly opportunityId: OpportunityId;
  readonly editionId?: EditionId;
  readonly stage: "prospect" | "committed";
  readonly asOf: ISODate;
  readonly seed: number;
  readonly draws: number;
  readonly assumptionSet: AssumptionSet;
  readonly costs: CostInputs;
  readonly funnel: FunnelInputs;
  readonly ruleSnapshotId: RuleSnapshotId;
}

export interface SensitivityBar {
  readonly inputId: string;
  readonly label: string;
  readonly grade: EvidenceGrade;
  readonly lowContribution: Money;
  readonly highContribution: Money;
  /** Absolute swing, used only for ordering the tornado. */
  readonly swing: Money;
}

export interface MonthlyProjection {
  readonly monthIndex: number;
  readonly month: ISODate;
  readonly paidOrders: number;
  readonly ownedOrders: number;
  readonly refunds: number;
  readonly chargebacks: number;
  readonly operatorReceipts: Money;
  readonly cashIn: Money;
  readonly cashOut: Money;
  readonly cumulativeCash: Money;
}

export interface ForecastResult {
  readonly stage: "prospect" | "committed";
  readonly draws: number;
  readonly seed: number;
  /** Ranking key for COMMITTED editions. */
  readonly contributionP10: Money;
  readonly contributionP50: Money;
  readonly contributionP90: Money;
  /** Ranking key for PROSPECTS (P50 collapses to -D when q < 0.5). */
  readonly contributionExpected: Money;
  /** Prospect only: P50 across draws where rights actually closed. */
  readonly contributionP50ConditionalOnClose?: Money;
  readonly lossProbabilityPpm: Ppm;
  /** Conditional on close at prospect stage; otherwise unconditional. */
  readonly peakWorkingCapitalP90: Money;
  readonly breakEvenMonth?: number;
  readonly monthly: readonly MonthlyProjection[];
  readonly sensitivity: readonly SensitivityBar[];
  /** Worst grade among inputs, shown to EXPLAIN interval width — never blended in. */
  readonly widestInputGrade: EvidenceGrade;
  readonly inputGrades: Readonly<Record<string, EvidenceGrade>>;
}

/** Frozen at commit. Changing the corpus later cannot change these numbers. */
export interface ForecastSnapshot {
  readonly id: ForecastSnapshotId;
  readonly tenantId: TenantId;
  readonly opportunityId: OpportunityId;
  readonly editionId?: EditionId;
  readonly asOf: ISODate;
  readonly horizonEnd: ISODate;
  readonly seed: number;
  readonly draws: number;
  readonly engineVersion: string;
  readonly corpusVersion: string;
  readonly ruleSnapshotId: RuleSnapshotId;
  readonly inputCanonicalJson: string;
  readonly ruleCanonicalJson: string;
  readonly sha256: string;
  readonly result: ForecastResult;
  readonly frozenAt: ISOInstant;
}

/** Why a launch missed its frozen forecast. Deliberately a closed taxonomy. */
export type VarianceCause =
  | "conversion_below_forecast"
  | "price_below_forecast"
  | "refunds_above_forecast"
  | "cac_above_forecast"
  | "launch_delayed"
  | "channel_rejected"
  | "partner_underperformed"
  | "production_cost_overrun"
  | "demand_absent"
  | "other";

export const VARIANCE_CAUSE_LABEL: Readonly<Record<VarianceCause, string>> = {
  conversion_below_forecast: "Conversion below forecast",
  price_below_forecast: "Realized price below forecast",
  refunds_above_forecast: "Refunds above forecast",
  cac_above_forecast: "CAC above forecast",
  launch_delayed: "Launch delayed",
  channel_rejected: "Channel rejected the edition",
  partner_underperformed: "Partner underperformed",
  production_cost_overrun: "Production cost overrun",
  demand_absent: "Local demand did not materialise",
  other: "Other",
};

/** A launch as a killable hypothesis. No causal-inference claims are made. */
export interface Experiment {
  readonly id: string;
  readonly tenantId: TenantId;
  readonly opportunityId: OpportunityId;
  readonly hypothesis: string;
  readonly deadline: ISODate;
  readonly lossLimit: Money;
  readonly decision: "running" | "continue" | "kill" | "scale";
  readonly outcomeNote?: string;
}
