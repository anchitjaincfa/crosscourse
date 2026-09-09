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
import { DEFAULT_RULE_SNAPSHOT, isEffectiveOn } from "@/engine/rules";

export { PROSPECT_NOT_ASSESSED_NOTE };

/**
 * The payback window the shelf-life gate compares against.
 *
 * A DECLARED STUDIO DEFAULT, not a forecast output. No repository method exposes
 * a per-edition payback figure and no forecast snapshot is on file for these
 * editions, so the studio states the product's own twelve-month contribution
 * horizon and says so on screen. Twelve months is inside the medium (24) and
 * slow (60) half-lives and outside the fast one (9), so a fast-decay source is
 * the case this catches.
 */
export const DECLARED_PAYBACK_MONTHS = 12;

export const PAYBACK_SOURCE_NOTE =
  `Shelf life is checked against a DECLARED ${DECLARED_PAYBACK_MONTHS}-month payback window: the ` +
  "product's own twelve-month contribution horizon. No forecast snapshot is on file for this " +
  "edition and no repository method exposes a per-edition payback figure, so this is a stated " +
  "studio assumption rather than a computed one.";

/** The channel port the gate resolves eligibility through. Pure, never throws. */
export const channelPort: ChannelEligibilityPort = ({ channel, on }) => {
  const matches = DEFAULT_RULE_SNAPSHOT.channelEligibility.filter(
    (r) => r.channel === channel && isEffectiveOn(r, on),
  );
  return matches.length === 1 ? matches[0] : undefined;
};

/**
 * The territory a locale names. `pt-BR` -> `BR`. When a locale carries no region
 * the locale itself is used, uppercased, so the gate has something explicit to
 * match rather than silently matching everything.
 */
export function territoryOfLocale(locale: string): string {
  const parts = locale.split("-");
  const region = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  return (region ?? locale).toUpperCase();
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
  return evaluateGates({
    stage: bundle.opportunity.stage,
    edition: { id: bundle.edition.id, tier: bundle.edition.tier, channel: bundle.edition.channel },
    course: { id: course.id, decayClass: course.decayClass, regulatedClaims: course.regulatedClaims },
    territory: territoryOfLocale(bundle.opportunity.locale),
    locale: bundle.opportunity.locale,
    evaluatedAt: bundle.evaluatedAt,
    rights: bundle.rights,
    voiceConsents: bundle.voiceConsents,
    sourceAssets: bundle.sourceAssets,
    clearances: bundle.clearances,
    partners: bundle.partners,
    signoffs: bundle.signoffs,
    requiredPaybackMonths: bundle.requiredPaybackMonths ?? DECLARED_PAYBACK_MONTHS,
    channelPort,
  });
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
