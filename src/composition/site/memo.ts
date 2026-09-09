/**
 * The printable opportunity memo, assembled as data.
 *
 * A memo is the artefact someone takes into a room where the decision is
 * actually made, so the rule here is simple and absolute: EVERY ASSUMPTION
 * APPEARS WITH ITS PROVENANCE AND ITS SOURCE DATE. A number with no visible
 * origin reads as a measurement, and this product measures nothing — it records
 * declarations over a simulated corpus.
 *
 * Two reporting rules from `@/contracts` are enforced in the assembly rather
 * than left to the page:
 *
 *  - The ranking key follows the stage: prospects rank by EXPECTED
 *    contribution, committed editions by P50. There is no "risk-adjusted P50".
 *  - An input's evidence grade is reported as the MECHANISM that set that
 *    input's interval width (Beta concentration for a rate, PERT spread for the
 *    rest), never as an overall score for the opportunity. There is no
 *    aggregate grade in this memo because there is no aggregate grade anywhere.
 */
import {
  GRADE_KAPPA,
  GRADE_PERT_SPREAD,
  type Course,
  type Edition,
  type EvidenceGrade,
  type ForecastSnapshot,
  type ISODate,
  type LocaleMarket,
  type Opportunity,
  type ProvenanceKind,
  type UncertainInput,
  type AssumptionSet,
} from "@/contracts";
import { PROSPECT_NOT_ASSESSED_NOTE } from "@/engine/gates/evaluate";

/** How an input's own grade widened (or narrowed) its own distribution. */
export type WidthMechanism = "kappa" | "spread" | "none";

export interface MemoAssumptionRow {
  readonly inputId: string;
  readonly label: string;
  readonly kind: UncertainInput["kind"];
  /** The central figure, formatted for reading. Never re-parsed. */
  readonly central: string;
  /** The declared band, where the input has one. */
  readonly range: string;
  readonly grade: EvidenceGrade;
  readonly widthMechanism: WidthMechanism;
  /** One sentence naming what this grade did to THIS input's interval. */
  readonly widthEffect: string;
  readonly provenanceKind: ProvenanceKind;
  readonly sourceAsOf: ISODate;
  readonly sourceUrl?: string;
  readonly sampleSize?: number;
  readonly provenanceNote?: string;
}

export interface MemoFreeze {
  readonly snapshotId: string;
  readonly frozenAt: string;
  readonly asOf: ISODate;
  readonly horizonEnd: ISODate;
  readonly seed: number;
  readonly draws: number;
  readonly engineVersion: string;
  readonly corpusVersion: string;
  readonly ruleSnapshotId: string;
  readonly sha256: string;
}

export interface OpportunityMemo {
  readonly opportunityId: string;
  readonly title: string;
  readonly stage: Opportunity["stage"];
  readonly locale: string;
  readonly marketName: string;
  readonly courseTitle: string;
  readonly courseInstructor: string;
  readonly sourcePlatform: string;
  /** Present only when the opportunity has a committed edition. */
  readonly tier?: Edition["tier"];
  readonly channel?: Edition["channel"];
  readonly assumptionSetName: string;
  readonly assumptionSetVersion: number;
  readonly assumptionSetNotes?: string;
  readonly assumptions: readonly MemoAssumptionRow[];
  /** Which of the three numbers ranks this row, and why. */
  readonly rankingKeyLabel: string;
  readonly rankingKeyReason: string;
  /** Gates are commit-only; a prospect memo says so rather than showing "blocked". */
  readonly gateNote: string;
  readonly freeze?: MemoFreeze;
  readonly snapshot?: ForecastSnapshot;
  readonly generatedAt: string;
}

export interface MemoInput {
  readonly opportunity: Opportunity;
  readonly course: Course | null;
  readonly market: LocaleMarket | null;
  readonly edition: Edition | null;
  readonly assumptionSet: AssumptionSet | null;
  readonly snapshot: ForecastSnapshot | null;
  readonly generatedAt: string;
}

const RATE_DIGITS = 3;

/** A declared 0..1 rate as a percentage. Display only; never re-parsed. */
const asPercent = (v: number): string => `${(v * 100).toFixed(1)}%`;
const asNumber = (v: number): string =>
  Number.isInteger(v) ? String(v) : v.toFixed(RATE_DIGITS);

function widthEffectFor(grade: EvidenceGrade, mechanism: WidthMechanism): string {
  if (mechanism === "kappa") {
    return (
      `Grade ${grade} set this input's Beta concentration to κ = ${GRADE_KAPPA[grade]}. ` +
      "A lower κ is a wider interval for this input alone; it is not a score for the opportunity."
    );
  }
  if (mechanism === "spread") {
    return (
      `Grade ${grade} multiplied this input's declared low–high band by ` +
      `×${GRADE_PERT_SPREAD[grade].toFixed(1)}. The widening is this input's own; ` +
      "no aggregate grade is fed back into any distribution."
    );
  }
  return `Grade ${grade} is recorded, but a fixed input has no distribution to widen.`;
}

/** Central value, declared band, and which mechanism the grade acted through. */
function describeInput(input: UncertainInput): {
  central: string;
  range: string;
  mechanism: WidthMechanism;
} {
  switch (input.kind) {
    case "rate":
      return { central: asPercent(input.mean), range: "Beta about the declared mean", mechanism: "kappa" };
    case "pert":
      return {
        central: asNumber(input.mode),
        range: `${asNumber(input.low)} – ${asNumber(input.high)}`,
        mechanism: "spread",
      };
    case "lognormal":
      return {
        central: asNumber(input.p50),
        range: `P50 ${asNumber(input.p50)} · P90 ${asNumber(input.p90)}`,
        mechanism: "spread",
      };
    case "categorical": {
      const weights = input.options.map((o) => `${asNumber(o.value)} @ ${asPercent(o.weight)}`);
      return { central: weights.join(", "), range: `${input.options.length} outcomes`, mechanism: "spread" };
    }
    case "fixed":
      return { central: asNumber(input.value), range: "fixed", mechanism: "none" };
  }
}

export function memoAssumptionRow(input: UncertainInput): MemoAssumptionRow {
  const { central, range, mechanism } = describeInput(input);
  const p = input.provenance;
  return {
    inputId: input.id,
    label: input.label,
    kind: input.kind,
    central,
    range,
    grade: input.grade,
    widthMechanism: mechanism,
    widthEffect: widthEffectFor(input.grade, mechanism),
    provenanceKind: p.kind,
    sourceAsOf: p.sourceAsOf,
    sourceUrl: p.sourceUrl,
    sampleSize: p.sampleSize,
    provenanceNote: p.note,
  };
}

const RANKING: Readonly<Record<Opportunity["stage"], { label: string; reason: string }>> = {
  prospect: {
    label: "Expected 12-month contribution",
    reason:
      "Prospects rank by expected contribution. With a rights-close probability below 0.5 the " +
      "median collapses to minus the diligence cost for every prospect, so a P50 ranking would " +
      "order noise. The median is still reported, conditional on close, as a second number.",
  },
  committed: {
    label: "P50 12-month contribution",
    reason:
      "Committed editions rank by P50 contribution. It is a median, not a risk-adjusted figure: " +
      "probability of loss and P90 peak working capital are reported beside it and never blended in.",
  },
  archived: {
    label: "Not ranked",
    reason: "An archived opportunity is not ranked against live work.",
  },
};

/** The reproducibility block: what was frozen, from what, and under which digest. */
function freezeOf(snapshot: ForecastSnapshot): MemoFreeze {
  return {
    snapshotId: snapshot.id,
    frozenAt: snapshot.frozenAt,
    asOf: snapshot.asOf,
    horizonEnd: snapshot.horizonEnd,
    seed: snapshot.seed,
    draws: snapshot.draws,
    engineVersion: snapshot.engineVersion,
    corpusVersion: snapshot.corpusVersion,
    ruleSnapshotId: snapshot.ruleSnapshotId,
    sha256: snapshot.sha256,
  };
}

export function buildOpportunityMemo(input: MemoInput): OpportunityMemo {
  const { opportunity, course, market, edition, assumptionSet, snapshot } = input;
  const ranking = RANKING[opportunity.stage];

  return {
    opportunityId: opportunity.id,
    title: opportunity.title,
    stage: opportunity.stage,
    locale: opportunity.locale,
    marketName: market?.displayName ?? opportunity.locale,
    courseTitle: course?.title ?? "Course not readable in this workspace",
    courseInstructor: course?.instructor ?? "—",
    sourcePlatform: course?.sourcePlatform ?? "—",
    tier: edition?.tier,
    channel: edition?.channel,
    assumptionSetName: assumptionSet?.name ?? "No assumption set on file",
    assumptionSetVersion: assumptionSet?.version ?? 0,
    assumptionSetNotes: assumptionSet?.notes,
    assumptions: (assumptionSet?.inputs ?? []).map(memoAssumptionRow),
    rankingKeyLabel: ranking.label,
    rankingKeyReason: ranking.reason,
    gateNote:
      opportunity.stage === "committed"
        ? "Gates are evaluated at commit and are boolean and blocking. They never feed a score: " +
          "mixing a blocker into a ranking number double-counts it."
        : PROSPECT_NOT_ASSESSED_NOTE,
    snapshot: snapshot ?? undefined,
    freeze: snapshot === null ? undefined : freezeOf(snapshot),
    generatedAt: input.generatedAt,
  };
}

/** Distinct source dates in a memo, oldest first. The staleness question, answered. */
export function memoSourceDates(memo: OpportunityMemo): readonly ISODate[] {
  const seen = new Set<string>();
  for (const row of memo.assumptions) seen.add(row.sourceAsOf);
  return [...seen].sort() as ISODate[];
}

/** True when every assumption in the memo carries a source date. */
export function memoIsFullySourced(memo: OpportunityMemo): boolean {
  return memo.assumptions.every((r) => r.sourceAsOf.length > 0);
}
