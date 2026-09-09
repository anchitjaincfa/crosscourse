/**
 * GATE PRESENTATION — branch on `evaluated` first, always.
 *
 * `GateReport.allPass` is `false` on a prospect report, because a prospect's
 * gates were never assessed. Rendering that as "blocked" is exactly the bug the
 * contract added `evaluated` to prevent, and blocking the top of the funnel
 * would destroy the screening tool. So every path through this module reads
 * `evaluated` before it reads `allPass`.
 *
 * Gates are boolean and blocking. Nothing here produces a score, a percentage
 * or a count that could be fed into a ranking: mixing a blocker into a ranking
 * number double-counts it.
 *
 * THE PARTIAL CASE, and why it exists. The shelf-life gate needs
 * `requiredPaybackMonths`, which the caller must take FROM THE FORECAST — the
 * gate deliberately never computes it. When an edition cannot be priced (no
 * settlement rule on file for its dimensions) there is no payback month, so
 * shelf life cannot be assessed. Rather than hide the five gates that CAN be
 * decided, this module evaluates them and returns a `partial` presentation that
 * says on its face that a partial report is not a pass.
 */
import {
  GATE_KINDS,
  isoInstant,
  type AssetClearance,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type GateKind,
  type GateReport,
  type GateResult,
  type ISODate,
  type ISOInstant,
  type OpportunityStage,
  type Partner,
  type RightsDeclaration,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";
import {
  PROSPECT_NOT_ASSESSED_NOTE,
  channelGate,
  clearanceGate,
  complianceGate,
  evaluateGates,
  partnerGate,
  rightsGate,
  type ChannelEligibilityPort,
  type GateInput,
} from "@/engine/gates/evaluate";
import { DEFAULT_RULE_SNAPSHOT, isEffectiveOn } from "@/engine/rules";

export { PROSPECT_NOT_ASSESSED_NOTE };

/**
 * Channel eligibility, resolved from the rule snapshot. Returns `undefined`
 * when no rule — or more than one — is on file, so the gate fails closed with
 * `CHANNEL_NO_RULE` rather than inventing permission.
 */
export const channelPort: ChannelEligibilityPort = ({ channel, on }) => {
  const matches = DEFAULT_RULE_SNAPSHOT.channelEligibility.filter(
    (rule) => rule.channel === channel && isEffectiveOn(rule, on),
  );
  return matches.length === 1 ? matches[0] : undefined;
};

/** The five gates that do not need a forecast. Shelf life is the sixth. */
export const FORECAST_INDEPENDENT_GATES: readonly GateKind[] = [
  "rights",
  "clearance",
  "channel",
  "compliance",
  "partner",
];
export const FORECAST_DEPENDENT_GATES: readonly GateKind[] = GATE_KINDS.filter(
  (kind) => !FORECAST_INDEPENDENT_GATES.includes(kind),
);

export const PARTIAL_REPORT_NOTE =
  "Shelf life could not be assessed: it compares the payback month a forecast supplies against " +
  "the content's decay half-life, and this edition has no settlement rule on file to be priced " +
  "against. A partial report is not a pass.";

export const NO_EDITION_NOTE =
  "This opportunity is committed but has no edition recorded, and gates are evaluated per " +
  "edition — tier and channel are what the rights, channel and clearance gates read.";

export const ARCHIVED_NOTE =
  "Archived. Gates are not evaluated on an archived opportunity, and no forecast is produced " +
  "for one.";

export interface GateFacts {
  readonly stage: OpportunityStage;
  readonly edition: Edition;
  readonly course: Course;
  readonly territory: string;
  readonly locale: string;
  readonly evaluatedAt: ISOInstant;
  readonly rights: readonly RightsDeclaration[];
  readonly voiceConsents: readonly VoiceConsent[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly clearances: readonly AssetClearance[];
  readonly partners: readonly Partner[];
  readonly signoffs: readonly ComplianceSignoff[];
}

const gateInput = (facts: GateFacts, requiredPaybackMonths: number): GateInput => ({
  stage: facts.stage,
  edition: facts.edition,
  course: facts.course,
  territory: facts.territory,
  locale: facts.locale,
  evaluatedAt: facts.evaluatedAt,
  rights: facts.rights,
  voiceConsents: facts.voiceConsents,
  sourceAssets: facts.sourceAssets,
  clearances: facts.clearances,
  partners: facts.partners,
  signoffs: facts.signoffs,
  requiredPaybackMonths,
  channelPort,
});

/** All six gates. Only ever called when a forecast supplied the payback month. */
export function evaluateAllGates(facts: GateFacts, requiredPaybackMonths: number): GateReport {
  return evaluateGates(gateInput(facts, requiredPaybackMonths));
}

/**
 * The five gates that need no forecast.
 *
 * `requiredPaybackMonths` is passed as 0 and is never read: `shelfLifeGate` is
 * not among the functions called. It is not a stand-in payback figure, and no
 * shelf-life verdict is derived from it.
 */
export function evaluateForecastIndependentGates(facts: GateFacts): readonly GateResult[] {
  if (facts.stage !== "committed") return [];
  const input = gateInput(facts, 0);
  return [rightsGate, clearanceGate, channelGate, complianceGate, partnerGate].map((fn) => fn(input));
}

/* -------------------------------------------------------------- presentation */

export type GatePresentation =
  | { readonly kind: "not_assessed"; readonly note: string }
  | { readonly kind: "archived"; readonly note: string }
  | { readonly kind: "no_edition"; readonly note: string }
  | {
      readonly kind: "full";
      readonly results: readonly GateResult[];
      readonly allPass: boolean;
      readonly blockedCount: number;
    }
  | {
      readonly kind: "partial";
      readonly results: readonly GateResult[];
      readonly blockedCount: number;
      readonly unassessed: readonly GateKind[];
      readonly note: string;
    };

export interface GatePresentationInput {
  readonly stage: OpportunityStage;
  readonly hasEdition: boolean;
  /** Present only when all six gates ran. */
  readonly report: GateReport | null;
  /** Present when only the forecast-independent gates could run. */
  readonly partialResults: readonly GateResult[] | null;
}

/**
 * The single decision about what a gate surface renders.
 *
 * Order matters and is asserted in `gates.test.ts`: archived, then stage, then
 * `evaluated`, then edition, and only then anything derived from `allPass`.
 */
export function presentGates(input: GatePresentationInput): GatePresentation {
  if (input.stage === "archived") return { kind: "archived", note: ARCHIVED_NOTE };
  if (input.stage !== "committed") return { kind: "not_assessed", note: PROSPECT_NOT_ASSESSED_NOTE };
  if (!input.hasEdition) return { kind: "no_edition", note: NO_EDITION_NOTE };

  if (input.report !== null && input.report.evaluated) {
    return {
      kind: "full",
      results: input.report.results,
      allPass: input.report.allPass,
      blockedCount: input.report.blockedCount,
    };
  }

  const partial = input.partialResults ?? [];
  return {
    kind: "partial",
    results: partial,
    blockedCount: partial.filter((r) => r.status === "blocked").length,
    unassessed: FORECAST_DEPENDENT_GATES,
    note: PARTIAL_REPORT_NOTE,
  };
}

/** A short cell for the list table. Never a score. */
export function gateSummaryText(presentation: GatePresentation): string {
  switch (presentation.kind) {
    case "archived":
      return "Archived";
    case "not_assessed":
      return "Not assessed";
    case "no_edition":
      return "No edition";
    case "full":
      return presentation.blockedCount === 0
        ? `All ${presentation.results.length} pass`
        : `${presentation.blockedCount} of ${presentation.results.length} blocked`;
    case "partial":
      return presentation.blockedCount === 0
        ? `${presentation.results.length} of ${GATE_KINDS.length} assessed, none blocked`
        : `${presentation.blockedCount} of ${presentation.results.length} assessed blocked`;
  }
}

export function gateSummaryTone(
  presentation: GatePresentation,
): "neutral" | "good" | "warn" | "bad" {
  switch (presentation.kind) {
    case "full":
      return presentation.allPass ? "good" : "bad";
    case "partial":
      return presentation.blockedCount > 0 ? "bad" : "warn";
    default:
      return "neutral";
  }
}

/**
 * `requiredPaybackMonths` from a forecast.
 *
 * `breakEvenMonth` is a zero-based month index, so month 0 means the plan is
 * whole inside its first month of trading — one month of payback. When the
 * forecast never recovers inside the twelve-month horizon the honest statement
 * is "more than twelve"; `HORIZON_MONTHS + 1` is passed as a LOWER BOUND and
 * flagged, because no larger figure is knowable from a twelve-month simulation.
 */
export function requiredPaybackMonths(
  breakEvenMonth: number | undefined,
  horizonMonths: number,
): { readonly months: number; readonly exceedsHorizon: boolean } {
  if (breakEvenMonth === undefined) return { months: horizonMonths + 1, exceedsHorizon: true };
  return { months: breakEvenMonth + 1, exceedsHorizon: false };
}

export const gateEvaluatedAt = (asOf: ISODate): ISOInstant =>
  isoInstant(`${asOf}T00:00:00.000Z`);
