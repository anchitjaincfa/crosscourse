/**
 * Feasibility gates and launch readiness for one edition.
 *
 * GATES ARE COMMIT-ONLY. Branch on `GateReport.evaluated` FIRST: a prospect's
 * report carries `evaluated: false` and `allPass: false`, and rendering that as
 * "blocked" is precisely the bug the contract was reshaped to prevent. When it
 * is false the surface renders `PROSPECT_NOT_ASSESSED_NOTE` — "we have not
 * checked" is not "it failed".
 *
 * Launch is refused (`GATE_BLOCKED`) while any gate is blocked or any measured
 * quality check is `fail` or `pending`. `pending` counts: an unsigned edition is
 * an unreviewed one, not a passing one.
 */
import {
  DECAY_HALF_LIFE_MONTHS,
  type AssetClearance,
  type ComplianceSignoff,
  type Course,
  type Edition,
  type GateReport,
  type ISODate,
  type ISOInstant,
  type LocaleMarket,
  type Opportunity,
  type Partner,
  type QualityCheckResult,
  type RightsDeclaration,
  type SourceAsset,
  type VoiceConsent,
} from "@/contracts";
import { isoDate } from "@/contracts";
import {
  PROSPECT_NOT_ASSESSED_NOTE,
  evaluateGates,
  type ChannelEligibilityPort,
} from "@/engine/gates/evaluate";
import { launchReadiness, type LaunchReadiness } from "@/engine/gates/pipeline";
import {
  DEFAULT_REQUIRED_PAYBACK_MONTHS,
  PAYBACK_SOURCE_NOTE,
  composeGateInput,
  defaultChannelPort,
  territoryForLocale,
} from "@/server/queries/gate-input-core";

export { PROSPECT_NOT_ASSESSED_NOTE };

/**
 * The payback window the shelf-life gate compares against.
 *
 * MOVED. The number and the sentence explaining it now live in
 * `@/server/queries/gate-input`, next to the one `GateInput` construction, so
 * the rights surface cannot pick a different one (it used to pass `0`). These
 * are re-exports; the value is unchanged at twelve months, and it is still a
 * DECLARED studio horizon rather than a forecast output.
 */
export const DECLARED_PAYBACK_MONTHS = DEFAULT_REQUIRED_PAYBACK_MONTHS;

export { PAYBACK_SOURCE_NOTE };

/**
 * The channel port the gate resolves eligibility through. Pure, never throws.
 * The shared one, so every surface reads the same rule snapshot.
 */
export const channelPort: ChannelEligibilityPort = defaultChannelPort;

/**
 * The territory a locale names. `pt-BR` -> `BR`.
 *
 * A THIN WRAPPER NOW. This was the studio's own derivation and the rights
 * surface had a different one that consulted the `LocaleMarket` row, so the
 * same edition could be evaluated against two territories. There is one
 * derivation, in `@/server/queries/gate-input`; calling it with no market row
 * reproduces exactly the locale-suffix behaviour this function always had.
 */
export function territoryOfLocale(locale: string): string {
  return territoryForLocale(locale);
}

export interface GateInputBundle {
  readonly edition: Edition;
  readonly opportunity: Opportunity;
  readonly course: Course | undefined;
  readonly rights: readonly RightsDeclaration[];
  readonly voiceConsents: readonly VoiceConsent[];
  readonly sourceAssets: readonly SourceAsset[];
  readonly clearances: readonly AssetClearance[];
  readonly partners: readonly Partner[];
  readonly signoffs: readonly ComplianceSignoff[];
  readonly evaluatedAt: ISOInstant;
  /**
   * The market row for the opportunity's locale, when the caller has one. With
   * it the territory comes from `LocaleMarket.country`; without it, from the
   * locale's region subtag. Same function either way.
   */
  readonly market?: LocaleMarket;
  readonly requiredPaybackMonths?: number;
}

/**
 * Evaluate the six gates for one edition.
 *
 * With no course on file the gates cannot be assessed at all, so this returns a
 * report marked `evaluated: false` rather than guessing a decay class — an
 * invented input would produce a confident wrong verdict.
 */
export function gateReportFor(bundle: GateInputBundle): GateReport {
  const course = bundle.course;
  if (course === undefined) {
    return {
      editionId: bundle.edition.id,
      results: [],
      evaluated: false,
      allPass: false,
      blockedCount: 0,
    };
  }
  // ONE construction, shared with the rights surface. See the module header of
  // `@/server/queries/gate-input` for the three decisions this settles.
  return evaluateGates(
    composeGateInput({
      edition: bundle.edition,
      opportunity: bundle.opportunity,
      course,
      ...(bundle.market === undefined ? {} : { market: bundle.market }),
      evaluatedAt: bundle.evaluatedAt,
      rights: bundle.rights,
      voiceConsents: bundle.voiceConsents,
      sourceAssets: bundle.sourceAssets,
      clearances: bundle.clearances,
      partners: bundle.partners,
      signoffs: bundle.signoffs,
      ...(bundle.requiredPaybackMonths === undefined
        ? {}
        : { requiredPaybackMonths: bundle.requiredPaybackMonths }),
    }),
  );
}

export interface StudioReadiness {
  readonly report: GateReport;
  readonly readiness: LaunchReadiness;
  /** How many quality checks could not be measured and are therefore unanswered. */
  readonly unmeasuredCount: number;
  /** True when the gates were never assessed — render the prospect note, not "blocked". */
  readonly notAssessed: boolean;
  readonly shelfLifeMonths: number | undefined;
  readonly paybackMonths: number;
}

export function studioReadiness(args: {
  readonly report: GateReport;
  readonly quality: readonly QualityCheckResult[];
  readonly unmeasuredCount: number;
  readonly course: Course | undefined;
  readonly paybackMonths?: number;
}): StudioReadiness {
  return {
    report: args.report,
    readiness: launchReadiness({ gates: args.report, quality: args.quality }),
    unmeasuredCount: args.unmeasuredCount,
    notAssessed: !args.report.evaluated,
    shelfLifeMonths:
      args.course === undefined ? undefined : DECAY_HALF_LIFE_MONTHS[args.course.decayClass],
    paybackMonths: args.paybackMonths ?? DECLARED_PAYBACK_MONTHS,
  };
}

/** The calendar date the gates were evaluated on, for a rule's effective window. */
export const evaluationDate = (at: ISOInstant): ISODate => isoDate(at.slice(0, 10));
